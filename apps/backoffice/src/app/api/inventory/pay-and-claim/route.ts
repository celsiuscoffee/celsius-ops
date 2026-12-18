import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserFromHeaders } from "@/lib/auth";
import { adjustStockByPackages } from "@/lib/stock";
import { guardReceiptPackages } from "@/lib/inventory/receipt-guard";
import { autoReceiveSkippedMessage, decideAutoReceive } from "@/lib/inventory/payment-guards";
import { guardOrderLinePrices } from "@/lib/inventory/po-price-guard";
import { assertNoDuplicateInvoice } from "@/lib/inventory/invoice-dedupe";
import { supersedePlaceholders } from "@/lib/inventory/supersede-placeholders";
import type { InvoiceFlag } from "@/lib/inventory/flag-detector";
import type { Prisma, ResolvedReceiptPackage } from "@celsius/db";

export async function GET(req: NextRequest) {
  const caller = await getUserFromHeaders(req.headers);
  if (!caller) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tab = req.nextUrl.searchParams.get("tab") || "pending";
  const search = req.nextUrl.searchParams.get("search") || "";

  const outlet = req.nextUrl.searchParams.get("outlet") || "";

  // Show both staff claims (PAY_AND_CLAIM) and direct payment requests (PAYMENT_REQUEST)
  const where: Record<string, unknown> = { orderType: { in: ["PAY_AND_CLAIM", "PAYMENT_REQUEST"] } };

  if (tab === "draft") {
    where.status = "DRAFT";
  } else if (tab === "pending") {
    where.status = { not: "DRAFT" };
    where.invoices = { some: { status: { in: ["PENDING", "OVERDUE"] } } };
  } else if (tab === "reimbursed") {
    where.status = { not: "DRAFT" };
    where.invoices = { every: { status: "PAID" } };
  }

  if (outlet) {
    where.outletId = outlet;
  }

  if (search) {
    where.OR = [
      { orderNumber: { contains: search, mode: "insensitive" } },
      { supplier: { name: { contains: search, mode: "insensitive" } } },
      { outlet: { name: { contains: search, mode: "insensitive" } } },
      { claimedBy: { name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const orders = await prisma.order.findMany({
    where,
    take: 200,
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      expenseCategory: true,
      status: true,
      totalAmount: true,
      notes: true,
      createdAt: true,
      outletId: true,
      outlet: { select: { id: true, name: true, code: true } },
      supplier: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      claimedById: true,
      claimedBy: { select: { id: true, name: true, bankName: true, bankAccountNumber: true, bankAccountName: true } },
      items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          unitPrice: true,
          totalPrice: true,
          product: { select: { name: true, sku: true, baseUom: true } },
          productPackage: { select: { packageLabel: true } },
        },
      },
      invoices: {
        select: {
          id: true, invoiceNumber: true, amount: true, status: true, photos: true,
          vendorName: true, vendorBankName: true, vendorBankAccountNumber: true, vendorBankAccountName: true,
          claimBatchId: true,
          claimBatch: { select: { id: true, batchNumber: true, status: true } },
        },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const mapped = orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    orderType: o.orderType,
    // Flow = REQUEST (finance pays vendor) vs CLAIM (reimburse staff) — derived from orderType
    flow: o.orderType === "PAYMENT_REQUEST" ? "REQUEST" : "CLAIM",
    expenseCategory: o.expenseCategory,
    outlet: o.outlet.name,
    outletId: o.outletId,
    outletCode: o.outlet.code,
    supplierId: o.supplier?.id ?? null,
    supplier: o.supplier?.name ?? "Unknown",
    claimedById: o.claimedById,
    claimedBy: o.claimedBy?.name ?? null,
    claimedByBank: o.claimedBy ? {
      bankName: o.claimedBy.bankName ?? null,
      bankAccountNumber: o.claimedBy.bankAccountNumber ?? null,
      bankAccountName: o.claimedBy.bankAccountName ?? null,
    } : null,
    createdBy: o.createdBy.name,
    totalAmount: Number(o.totalAmount),
    notes: o.notes,
    createdAt: o.createdAt.toISOString(),
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      product: i.product.name,
      sku: i.product.sku,
      uom: i.productPackage?.packageLabel ?? i.product.baseUom,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      totalPrice: Number(i.totalPrice),
    })),
    status: o.status,
    invoice: o.invoices[0]
      ? {
          id: o.invoices[0].id,
          invoiceNumber: o.invoices[0].invoiceNumber,
          amount: Number(o.invoices[0].amount),
          status: o.invoices[0].status,
          photoCount: o.invoices[0].photos.length,
          photos: o.invoices[0].photos,
          claimBatchId: o.invoices[0].claimBatchId,
          claimBatch: o.invoices[0].claimBatch,
          vendorName: o.invoices[0].vendorName ?? null,
          vendorBank: o.invoices[0].vendorBankName ? {
            bankName: o.invoices[0].vendorBankName,
            accountNumber: o.invoices[0].vendorBankAccountNumber ?? null,
            accountName: o.invoices[0].vendorBankAccountName ?? null,
          } : null,
        }
      : null,
  }));

  return NextResponse.json(mapped);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const {
    outletId, claimedById, items, notes, photos, purchaseDate, dueDate,
    draft, quickUpload, aiExtracted, invoiceNumber: bodyInvoiceNumber,
    // New fields for asset/maintenance/other expense requests:
    expenseCategory,          // "INGREDIENT" (default) | "ASSET" | "MAINTENANCE" | "OTHER"
    flow,                     // "CLAIM" (default) | "REQUEST" — REQUEST = finance pays one-off vendor
    vendorName,               // free-text one-off vendor (no Supplier record)
    vendorBankName,
    vendorBankAccountNumber,
    vendorBankAccountName,
  } = body;
  let { supplierId } = body;
  const { amount: bodyAmount } = body;

  const isDraft = draft === true;
  const isQuickUpload = quickUpload === true;
  const category: "INGREDIENT" | "ASSET" | "MAINTENANCE" | "OTHER" = expenseCategory || "INGREDIENT";
  const isIngredient = category === "INGREDIENT";
  const requestFlow: "CLAIM" | "REQUEST" = flow === "REQUEST" ? "REQUEST" : "CLAIM";

  // Auto-assign ad-hoc supplier for ingredient pay & claim if none provided.
  // For non-ingredient (asset/maintenance/other) we leave supplier null and
  // rely on one-off vendor fields instead.
  if (!supplierId && isIngredient) {
    const adhoc = await prisma.supplier.findFirst({ where: { supplierCode: "ADHOC" } });
    if (adhoc) supplierId = adhoc.id;
  }

  // Non-ingredient expenses (asset/maintenance/other) don't need items/supplier —
  // they're a single amount + description + optional vendor details.
  const requiresItems = isIngredient;

  // For non-draft non-quick-upload: require supplier + staff + items (ingredient)
  // or outletId + amount + either claimant (CLAIM) or vendor info (REQUEST) for others.
  if (!isDraft && !isQuickUpload) {
    if (requiresItems) {
      if (!outletId || !supplierId || !claimedById || !items?.length) {
        return NextResponse.json(
          { error: "outletId, supplierId, claimedById, and items are required" },
          { status: 400 },
        );
      }
    } else {
      if (!outletId || !bodyAmount) {
        return NextResponse.json(
          { error: "outletId and amount are required for asset/maintenance/other requests" },
          { status: 400 },
        );
      }
      if (requestFlow === "CLAIM" && !claimedById) {
        return NextResponse.json({ error: "claimedById required for claim flow" }, { status: 400 });
      }
      if (requestFlow === "REQUEST" && !vendorName) {
        return NextResponse.json({ error: "vendorName required for payment request flow" }, { status: 400 });
      }
    }
  }

  // For draft or quick upload: at minimum need outletId
  if ((isDraft || isQuickUpload) && !outletId) {
    return NextResponse.json({ error: "outletId is required" }, { status: 400 });
  }

  const caller = await getUserFromHeaders(req.headers);
  if (!caller) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
  // Generate order number with PC- prefix. Use MAX(orderNumber) over the whole
  // PC-<code>- namespace so PAYMENT_REQUEST orders (also PC-) don't collide
  // with fresh PAY_AND_CLAIM numbering.
  const outletRecord = await prisma.outlet.findUniqueOrThrow({ where: { id: outletId } });
  type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
  const nextPcOrderNumber = async (tx: Tx, offset: number) => {
    const maxResult = await tx.order.aggregate({
      where: { orderNumber: { startsWith: `PC-${outletRecord.code}-` } },
      _max: { orderNumber: true },
    });
    const lastNum = maxResult._max.orderNumber
      ? parseInt(maxResult._max.orderNumber.split("-").pop() || "0", 10)
      : 0;
    return `PC-${outletRecord.code}-${String(lastNum + 1 + offset).padStart(4, "0")}`;
  };
  // Invoice number — use MAX(invoiceNumber) starting with INV- so concurrent
  // submits don't both compute the same N+1 from count(). Falls back to the
  // user-supplied invoice number when present.
  // GRNI namespace: fabricated numbers must be visibly fake and never collide
  // with a supplier's own numbering (see lib/inventory/placeholder-number.ts).
  const nextInvoiceNumber = async (tx: Tx, offset: number) => {
    const maxResult = await tx.invoice.aggregate({
      where: { invoiceNumber: { startsWith: "GRNI-" } },
      _max: { invoiceNumber: true },
    });
    const lastNum = maxResult._max.invoiceNumber
      ? parseInt(maxResult._max.invoiceNumber.split("-").pop() || "0", 10)
      : 0;
    return `GRNI-${String(lastNum + 1 + offset).padStart(4, "0")}`;
  };
  const isUniqueViolation = (e: unknown) =>
    e instanceof Error && e.message.includes("Unique constraint");

  const itemsTotal = items?.length
    ? items.reduce(
        (sum: number, i: { quantity: number; unitPrice: number }) => sum + i.quantity * i.unitPrice,
        0,
      )
    : 0;
  // Use explicit amount if provided (from quick upload full form), else use items total
  const totalAmount = (bodyAmount && Number(bodyAmount) > 0) ? Number(bodyAmount) : itemsTotal;

  // Price↔package guard on every itemised line, draft or not — these lines feed
  // the same 12-month price history the guard reads from, and a claim line at
  // the wrong pack's price is as corrupting as a PO line. 400
  // PRICE_PACKAGE_MISMATCH; body.overridePriceGuard demotes it to a warning.
  const priceWarnings: string[] = [];
  if (items?.length) {
    const priceGuard = await guardOrderLinePrices(items, { override: body.overridePriceGuard === true });
    if (!priceGuard.ok) return priceGuard.response;
    priceWarnings.push(...priceGuard.warnings);
  }

  // Duplicate-invoice guard for the invoice each branch below creates. A
  // re-keyed number (409 DUPLICATE_INVOICE unless body.overrideDuplicate) is
  // refused; a same-supplier same-amount match inside the window is advisory
  // and lands on the new invoice as a DUPLICATE_SUSPECT flag.
  const dedupe = await assertNoDuplicateInvoice(
    {
      supplierId: supplierId || null,
      invoiceNumber: bodyInvoiceNumber?.trim() || null,
      amount: totalAmount,
      issueDate: purchaseDate ? new Date(purchaseDate) : null,
    },
    { override: body.overrideDuplicate === true },
  );
  if (!dedupe.ok) return dedupe.response;
  const dedupeFlags: InvoiceFlag[] = dedupe.match
    ? [{
        code: "DUPLICATE_SUSPECT",
        message: `Matches ${dedupe.match.invoiceNumber} (${dedupe.match.status}, RM ${dedupe.match.amount.toFixed(2)}, ${dedupe.match.issueDate}) — ${dedupe.match.reason.replace(/_/g, " ")}. Check before paying.`,
        detectedAt: new Date().toISOString(),
        meta: { match: dedupe.match, source: "pay-and-claim", overridden: body.overrideDuplicate === true },
      }]
    : [];
  const dedupeFlagData = dedupeFlags.length > 0
    ? { flags: dedupeFlags as unknown as Prisma.InputJsonValue }
    : {};

  // Store AI-extracted data in notes for draft/quick-upload review
  const orderNotes = (isDraft || isQuickUpload) && aiExtracted
    ? JSON.stringify({ userNotes: notes || null, aiExtracted })
    : notes || null;

  if (isDraft || isQuickUpload) {
    // ── Draft / Quick Upload mode ──
    // Order + invoice (+ optional receiving) created atomically. Previously these
    // ran as separate Prisma calls outside any tx — when invoice creation hit a
    // unique-constraint collision under concurrent submits (count()-based number
    // generation), the order persisted with the receipt photos vanishing into the
    // failed request, leaving an "orphan" order with no invoice and no photos.
    // Both pieces now commit together or roll back together.
    const invoiceStatus = isQuickUpload && !isDraft ? "PENDING" : "DRAFT";
    const invoicePaymentType = requestFlow === "REQUEST" ? "SUPPLIER" : "STAFF_CLAIM";
    const orderType = requestFlow === "REQUEST" ? "PAYMENT_REQUEST" : "PAY_AND_CLAIM";

    // Goods on this bill would be booked into stock. Only do that when the
    // person keying it can vouch for the delivery (decideAutoReceive); else the
    // order waits for the outlet to receive it in the staff app.
    const booksGoods = !!(isQuickUpload && !isDraft && items?.length && supplierId);
    const receiveDecision = booksGoods
      ? decideAutoReceive({
          flow: requestFlow,
          callerId: caller.id,
          callerOutletId: caller.outletId,
          outletId,
          photoCount: Array.isArray(photos) ? photos.length : 0,
          claimantId: requestFlow === "REQUEST" ? null : (claimedById || caller.id),
        })
      : null;
    const willCreateReceiving = !!receiveDecision?.receive;
    const orderStatus = isQuickUpload && !isDraft
      ? (booksGoods && !willCreateReceiving ? "AWAITING_DELIVERY" : "COMPLETED")
      : "DRAFT";
    if (receiveDecision && !receiveDecision.receive) {
      priceWarnings.push(autoReceiveSkippedMessage(receiveDecision.reason));
    }

    // Guard before the transaction: a Pay & Claim receipt books stock, and an
    // unresolved package books it at factor 1. Pay & Claim has no PO to fall
    // back on, so the receiver's choice (or a product with a single package)
    // is the only evidence there is.
    let pcResolved: ResolvedReceiptPackage[] = [];
    if (willCreateReceiving) {
      const guard = await guardReceiptPackages(items);
      if (!guard.ok) return guard.response;
      pcResolved = guard.resolved;
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Order — retry on orderNumber collision
      let order;
      for (let attempt = 0; attempt < 5; attempt++) {
        const orderNumber = await nextPcOrderNumber(tx, attempt);
        try {
          order = await tx.order.create({
            data: {
              orderNumber,
              orderType,
              expenseCategory: category,
              outletId,
              supplierId: supplierId || null,
              status: orderStatus,
              totalAmount,
              notes: orderNotes,
              deliveryDate: purchaseDate ? new Date(purchaseDate) : new Date(),
              createdById: caller.id,
              claimedById: requestFlow === "REQUEST" ? null : (claimedById || caller.id),
              ...(items?.length
                ? {
                    items: {
                      create: items.map((i: { productId: string; productPackageId?: string; quantity: number; unitPrice: number }, idx: number) => ({
                        productId: i.productId,
                        // Carry the resolved package onto the order line too —
                        // it is what later receipts fall back to.
                        productPackageId: pcResolved[idx]?.productPackageId ?? i.productPackageId ?? null,
                        quantity: i.quantity,
                        unitPrice: i.unitPrice,
                        totalPrice: i.quantity * i.unitPrice,
                      })),
                    },
                  }
                : {}),
            },
          });
          break;
        } catch (e: unknown) {
          if (!isUniqueViolation(e) || attempt === 4) throw e;
        }
      }
      if (!order) throw new Error("Failed to generate unique order number after 5 attempts");

      // 2. Invoice — retry on invoiceNumber collision unless caller pinned one
      let invoice;
      for (let attempt = 0; attempt < 5; attempt++) {
        const invoiceNumber = bodyInvoiceNumber?.trim() || (await nextInvoiceNumber(tx, attempt));
        try {
          invoice = await tx.invoice.create({
            data: {
              invoiceNumber,
              orderId: order.id,
              outletId,
              supplierId: supplierId || null,
              amount: totalAmount,
              status: invoiceStatus,
              paymentType: invoicePaymentType,
              expenseCategory: category,
              claimedById: requestFlow === "REQUEST" ? null : (claimedById || caller.id),
              vendorName: vendorName || null,
              vendorBankName: vendorBankName || null,
              vendorBankAccountNumber: vendorBankAccountNumber || null,
              vendorBankAccountName: vendorBankAccountName || null,
              photos: photos || [],
              issueDate: purchaseDate ? new Date(purchaseDate) : new Date(),
              dueDate: dueDate ? new Date(dueDate) : null,
              notes: isDraft
                ? (notes ? `Draft: ${notes}` : `Draft ${category.toLowerCase()} ${requestFlow === "REQUEST" ? "payment request" : "claim"}`)
                : (notes ? `Quick upload: ${notes}` : `Quick upload ${category.toLowerCase()} ${requestFlow === "REQUEST" ? "payment request" : "claim"}`),
              ...dedupeFlagData,
            },
          });
          break;
        } catch (e: unknown) {
          // If caller passed an explicit invoiceNumber, don't retry — surface the
          // collision so they can choose a different one.
          if (bodyInvoiceNumber?.trim() || !isUniqueViolation(e) || attempt === 4) throw e;
        }
      }
      if (!invoice) throw new Error("Failed to generate unique invoice number after 5 attempts");

      // 2b. The bill for goods already received: retire the GRNI placeholder(s)
      //     it replaces, or the goods are counted twice (drafts wait for submit).
      const superseded = invoiceStatus === "PENDING"
        ? await supersedePlaceholders(tx, {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            supplierId: supplierId || null,
            outletId,
            amount: totalAmount,
            issueDate: invoice.issueDate,
          })
        : [];

      // 3. Optional receiving for QuickUpload with items
      let receiving = null as { id: string } | null;
      if (willCreateReceiving) {
        receiving = await tx.receiving.create({
          data: {
            orderId: order.id,
            outletId,
            supplierId: supplierId!,
            receivedById: receiveDecision!.receive ? receiveDecision!.receivedById : caller.id,
            status: "COMPLETE",
            notes: notes ? `Pay & Claim: ${notes}` : "Pay & Claim",
            invoicePhotos: photos || [],
            items: {
              create: items.map((i: { productId: string; productPackageId?: string; quantity: number }, idx: number) => ({
                productId: i.productId,
                productPackageId: pcResolved[idx].productPackageId,
                orderedQty: i.quantity,
                receivedQty: i.quantity,
              })),
            },
          },
          select: { id: true },
        });
      }

      // 4. Stock — in the SAME transaction as the receiving it books, so the
      //    two can never disagree (previously a post-commit side effect).
      if (receiving) {
        await adjustStockByPackages(
          outletId,
          items.map((i: { productId: string; quantity: number }, idx: number) => ({
            productId: i.productId,
            productPackageId: pcResolved[idx].productPackageId,
            quantity: i.quantity,
          })),
          tx,
        );
      }

      return { order, invoice, receiving, superseded };
    }, { timeout: 20_000 });

    return NextResponse.json(
      {
        order: { id: result.order.id, orderNumber: result.order.orderNumber },
        ...(result.receiving ? { receiving: { id: result.receiving.id } } : {}),
        invoice: { id: result.invoice.id, invoiceNumber: result.invoice.invoiceNumber },
        ...(result.superseded.length ? { supersededPlaceholders: result.superseded } : {}),
        ...(priceWarnings.length ? { warnings: priceWarnings } : {}),
      },
      { status: 201 },
    );
  }

  // ── Non-draft: full flow ──
  // For INGREDIENT: create order + receiving + invoice (atomic), then stock adjust.
  // For non-ingredient (asset/maintenance/other): create order + invoice only.
  const invoicePaymentType = requestFlow === "REQUEST" ? "SUPPLIER" : "STAFF_CLAIM";
  const orderType = requestFlow === "REQUEST" ? "PAYMENT_REQUEST" : "PAY_AND_CLAIM";
  const booksFullGoods = !!(isIngredient && items?.length && supplierId);
  const fullReceiveDecision = booksFullGoods
    ? decideAutoReceive({
        flow: requestFlow,
        callerId: caller.id,
        callerOutletId: caller.outletId,
        outletId,
        photoCount: Array.isArray(photos) ? photos.length : 0,
        claimantId: requestFlow === "REQUEST" ? null : claimedById,
      })
    : null;
  const willCreateFullReceiving = !!fullReceiveDecision?.receive;
  if (fullReceiveDecision && !fullReceiveDecision.receive) {
    priceWarnings.push(autoReceiveSkippedMessage(fullReceiveDecision.reason));
  }
  const noteLabel = requestFlow === "REQUEST"
    ? `${category.toLowerCase()} payment request`
    : `${category.toLowerCase()} claim`;

  // Same guard as the quick-upload path above, before anything commits.
  let fullResolved: ResolvedReceiptPackage[] = [];
  if (willCreateFullReceiving) {
    const guard = await guardReceiptPackages(items);
    if (!guard.ok) return guard.response;
    fullResolved = guard.resolved;
  }

  const result = await prisma.$transaction(async (tx) => {
    // 1. Order
    let order;
    for (let attempt = 0; attempt < 5; attempt++) {
      const orderNumber = await nextPcOrderNumber(tx, attempt);
      try {
        order = await tx.order.create({
          data: {
            orderNumber,
            orderType,
            expenseCategory: category,
            outletId,
            supplierId: supplierId || null,
            // Ingredients nobody at the outlet has confirmed wait for the
            // outlet to receive them, like any PO.
            status: booksFullGoods && !willCreateFullReceiving ? "AWAITING_DELIVERY" : "COMPLETED",
            totalAmount,
            notes: notes || null,
            deliveryDate: purchaseDate ? new Date(purchaseDate) : new Date(),
            createdById: caller.id,
            claimedById: requestFlow === "REQUEST" ? null : claimedById,
            ...(items?.length
              ? {
                  items: {
                    create: items.map((i: { productId: string; productPackageId?: string; quantity: number; unitPrice: number }, idx: number) => ({
                      productId: i.productId,
                      productPackageId: fullResolved[idx]?.productPackageId ?? i.productPackageId ?? null,
                      quantity: i.quantity,
                      unitPrice: i.unitPrice,
                      totalPrice: i.quantity * i.unitPrice,
                    })),
                  },
                }
              : {}),
          },
        });
        break;
      } catch (e: unknown) {
        if (!isUniqueViolation(e) || attempt === 4) throw e;
      }
    }
    if (!order) throw new Error("Failed to generate unique order number after 5 attempts");

    // 2. Receiving — only for INGREDIENT
    let receiving = null as { id: string } | null;
    if (willCreateFullReceiving) {
      receiving = await tx.receiving.create({
        data: {
          orderId: order.id,
          outletId,
          supplierId: supplierId!,
          receivedById: fullReceiveDecision!.receive ? fullReceiveDecision!.receivedById : caller.id,
          status: "COMPLETE",
          notes: notes ? `Pay & Claim: ${notes}` : "Pay & Claim",
          invoicePhotos: photos || [],
          items: {
            create: items.map((i: { productId: string; productPackageId?: string; quantity: number }, idx: number) => ({
              productId: i.productId,
              productPackageId: fullResolved[idx].productPackageId,
              orderedQty: i.quantity,
              receivedQty: i.quantity,
            })),
          },
        },
        select: { id: true },
      });
    }

    // 3. Invoice — retry on invoiceNumber collision
    let invoice;
    for (let attempt = 0; attempt < 5; attempt++) {
      const invoiceNumber = await nextInvoiceNumber(tx, attempt);
      try {
        invoice = await tx.invoice.create({
          data: {
            invoiceNumber,
            orderId: order.id,
            outletId,
            supplierId: supplierId || null,
            amount: totalAmount,
            status: "PENDING",
            paymentType: invoicePaymentType,
            expenseCategory: category,
            claimedById: requestFlow === "REQUEST" ? null : claimedById,
            vendorName: vendorName || null,
            vendorBankName: vendorBankName || null,
            vendorBankAccountNumber: vendorBankAccountNumber || null,
            vendorBankAccountName: vendorBankAccountName || null,
            photos: photos || [],
            issueDate: purchaseDate ? new Date(purchaseDate) : new Date(),
            dueDate: dueDate ? new Date(dueDate) : null,
            notes: notes ? `${noteLabel}: ${notes}` : noteLabel,
            ...dedupeFlagData,
          },
        });
        break;
      } catch (e: unknown) {
        if (!isUniqueViolation(e) || attempt === 4) throw e;
      }
    }
    if (!invoice) throw new Error("Failed to generate unique invoice number after 5 attempts");

    // 4. Stock — same transaction as the receiving (see the draft path above).
    if (receiving) {
      await adjustStockByPackages(
        outletId,
        items.map((i: { productId: string; quantity: number }, idx: number) => ({
          productId: i.productId,
          productPackageId: fullResolved[idx].productPackageId,
          quantity: i.quantity,
        })),
        tx,
      );
    }

    return { order, invoice, receiving };
  }, { timeout: 20_000 });

  return NextResponse.json(
    {
      order: { id: result.order.id, orderNumber: result.order.orderNumber },
      receiving: result.receiving ? { id: result.receiving.id } : null,
      invoice: { id: result.invoice.id, invoiceNumber: result.invoice.invoiceNumber },
      ...(priceWarnings.length ? { warnings: priceWarnings } : {}),
    },
    { status: 201 },
  );
  } catch (err) {
    console.error("Pay & Claim POST error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
