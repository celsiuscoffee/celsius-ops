import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Screen } from "../../../components/Screen";
import { PageHeader } from "../../../components/PageHeader";
import {
  AlertTriangle,
  Camera,
  Check,
  Package,
  Truck,
  X,
} from "lucide-react-native";
import { useStaff } from "../../../lib/store";
import {
  createReceiving,
  listPendingOrders,
  listRecentReceivings,
  type PendingOrder,
  type ReceivingRecord,
} from "../../../lib/ops/inventory";
import {
  ReceiptCapture,
  type CapturedPhoto,
} from "../../../components/ReceiptCapture";
import { uploadPhoto } from "../../../lib/upload";
import { useCelsius } from "../../../lib/celsius-ui";

const PENDING_STATUSES = ["SENT", "AWAITING_DELIVERY", "PARTIALLY_RECEIVED"];

// What the CURRENT delivery should bring: the remaining balance on a
// partially-received PO (its `quantity` was overwritten to the cumulative
// already received — prefill that and confirming would double-receive),
// else the ordered quantity.
const expectedNow = (item: { quantity: number; remainingQty?: number }) =>
  item.remainingQty ?? item.quantity;

type ReceivedRow = {
  qty: string;
  expiryDate?: string;
  discrepancyReason?: string;
};

export default function ReceivingPage() {
  const C = useCelsius().color;
  const session = useStaff((s) => s.session);
  const [orders, setOrders] = useState<PendingOrder[]>([]);
  const [recent, setRecent] = useState<ReceivingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPO, setSelectedPO] = useState<PendingOrder | null>(null);
  const [received, setReceived] = useState<Record<string, ReceivedRow>>({});
  const [photos, setPhotos] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ordersData, recentData] = await Promise.all([
        listPendingOrders().catch(
          () => ({ items: [] }) as { items: PendingOrder[] },
        ),
        listRecentReceivings().catch(() => [] as ReceivingRecord[]),
      ]);
      const ords = Array.isArray(ordersData)
        ? ordersData
        : ordersData.items ?? [];
      setOrders(ords.filter((o) => PENDING_STATUSES.includes(o.status)));
      const recs = Array.isArray(recentData)
        ? recentData
        : recentData.data ?? [];
      setRecent(recs.slice(0, 5));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openPO = (po: PendingOrder) => {
    setSelectedPO(po);
    // Pre-fill the expected quantities (happy path). For a partially-received
    // PO that's the REMAINING balance, not the (overwritten) line quantity.
    const prefill: Record<string, ReceivedRow> = {};
    for (const item of po.items) {
      prefill[item.id] = { qty: String(expectedNow(item)) };
    }
    setReceived(prefill);
    setPhotos([]);
  };

  const updateQty = (itemId: string, qty: string) => {
    setReceived((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? { qty: "" }), qty },
    }));
  };

  const stepQty = (itemId: string, delta: number, ordered: number) => {
    setReceived((prev) => {
      const cur = parseFloat(prev[itemId]?.qty ?? String(ordered));
      const next = Math.max(0, cur + delta);
      return {
        ...prev,
        [itemId]: { ...(prev[itemId] ?? { qty: "" }), qty: String(next) },
      };
    });
    Haptics.selectionAsync().catch(() => {});
  };

  const setDiscrepancyReason = (itemId: string, reason: string) => {
    setReceived((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? { qty: "" }), discrepancyReason: reason },
    }));
  };

  const handleCapture = async (photo: CapturedPhoto) => {
    setCameraOpen(false);
    setUploadingPhoto(true);
    try {
      const url = await uploadPhoto(photo);
      setPhotos((p) => [...p, url]);
    } catch (e) {
      Alert.alert("Upload failed", e instanceof Error ? e.message : "Try again.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const submit = async () => {
    if (!selectedPO || !session?.outletId) return;
    setSubmitting(true);
    try {
      await createReceiving({
        orderId: selectedPO.id,
        outletId: session.outletId,
        supplierId: selectedPO.supplierId,
        items: selectedPO.items.map((item) => {
          const r = received[item.id];
          const qty = parseFloat(r?.qty ?? "0") || 0;
          return {
            productId: item.productId,
            // Snapshot the ORIGINAL order target so later receivings'
            // completeness math stays anchored (line quantity is overwritten
            // to cumulative received after each receiving).
            orderedQty: item.orderedOriginalQty ?? item.quantity,
            receivedQty: qty,
            expiryDate: r?.expiryDate || undefined,
            discrepancyReason:
              qty !== expectedNow(item)
                ? r?.discrepancyReason || "Quantity mismatch"
                : undefined,
          };
        }),
        notes: null,
        invoicePhotos: photos,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      Alert.alert("Recorded", "Inventory will be updated shortly.");
      setSelectedPO(null);
      setReceived({});
      setPhotos([]);
      load();
    } catch (e) {
      Alert.alert(
        "Couldn't submit",
        e instanceof Error ? e.message : "Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (cameraOpen) {
    return (
      <Modal animationType="slide" presentationStyle="fullScreen">
        <ReceiptCapture
          onCapture={handleCapture}
          onCancel={() => setCameraOpen(false)}
        />
      </Modal>
    );
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator color={C["text-3"]} />
      </View>
    );
  }

  // Receive detail view
  if (selectedPO) {
    return (
      <ReceiveDetail
        po={selectedPO}
        received={received}
        photos={photos}
        uploadingPhoto={uploadingPhoto}
        submitting={submitting}
        onBack={() => setSelectedPO(null)}
        onUpdateQty={updateQty}
        onStepQty={stepQty}
        onSetReason={setDiscrepancyReason}
        onOpenCamera={() => setCameraOpen(true)}
        onRemovePhoto={(i) => setPhotos((p) => p.filter((_, idx) => idx !== i))}
        onSubmit={submit}
      />
    );
  }

  return (
    <Screen edges={["top", "left", "right"]}>
      <PageHeader title="Receiving" back />
      <FlatList
        className="flex-1"
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerClassName="pt-2 pb-12"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={C["text-3"]}
        />
      }
      ListHeaderComponent={
        <View>
          <View className="flex-row items-center gap-2">
            <Truck color={C["text-2"]} size={16} />
            <Text className="text-base font-body-semi text-text">
              Expected today
            </Text>
            <View className="rounded-full bg-sunken px-2 py-0.5">
              <Text className="text-xs font-body-bold text-text">
                {orders.length}
              </Text>
            </View>
          </View>
        </View>
      }
      ListEmptyComponent={
        <View className="mt-6 items-center py-8">
          <Truck color={C["text-3"]} size={32} />
          <Text className="mt-2 text-sm font-body text-text-3">
            No pending deliveries
          </Text>
        </View>
      }
      ItemSeparatorComponent={() => <View className="h-2" />}
      renderItem={({ item: po }) => (
        <Pressable
          onPress={() => openPO(po)}
          className="rounded-2xl border border-line bg-surface px-3 py-3 active:bg-sunken"
        >
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1">
              <Text className="text-base font-body-medium text-text">
                {po.supplier}
              </Text>
              <Text className="text-xs font-body text-text-3">
                {po.orderNumber} · {po.items.length} item
                {po.items.length === 1 ? "" : "s"} · RM{" "}
                {Number(po.totalAmount ?? 0).toFixed(2)}
              </Text>
            </View>
            <View className="items-end gap-1">
              {po.status === "PARTIALLY_RECEIVED" ? (
                <View className="rounded-full bg-warn-soft px-2 py-0.5">
                  <Text className="text-xs font-body-bold text-warn-text">
                    Partial
                  </Text>
                </View>
              ) : null}
              <Package color={C["text-3"]} size={16} />
            </View>
          </View>
        </Pressable>
      )}
      ListFooterComponent={
        recent.length > 0 ? (
          <View className="mt-6">
            <Text className="mb-2 text-sm font-body-semi text-text-2">
              Recently received
            </Text>
            <View className="gap-1.5">
              {recent.map((r) => (
                <View
                  key={r.id}
                  className="flex-row items-center justify-between rounded-2xl border border-line bg-surface px-3 py-2.5"
                >
                  <View className="flex-1">
                    <Text className="text-base font-body-medium text-text">
                      {r.supplier}
                    </Text>
                    <Text className="text-xs font-body text-text-3">
                      {r.orderNumber} · {fmtRelative(r.receivedAt)}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text className="text-xs font-body text-text-3">
                      {r.items.length} item{r.items.length === 1 ? "" : "s"}
                    </Text>
                    {r.status === "COMPLETE" ? (
                      <Check color={C["ok-text"]} size={16} />
                    ) : (
                      <AlertTriangle color={C.warn} size={16} />
                    )}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null
      }
      showsVerticalScrollIndicator={false}
    />
    </Screen>
  );
}

function ReceiveDetail({
  po,
  received,
  photos,
  uploadingPhoto,
  submitting,
  onBack,
  onUpdateQty,
  onStepQty,
  onSetReason,
  onOpenCamera,
  onRemovePhoto,
  onSubmit,
}: {
  po: PendingOrder;
  received: Record<string, ReceivedRow>;
  photos: string[];
  uploadingPhoto: boolean;
  submitting: boolean;
  onBack: () => void;
  onUpdateQty: (id: string, qty: string) => void;
  onStepQty: (id: string, delta: number, ordered: number) => void;
  onSetReason: (id: string, reason: string) => void;
  onOpenCamera: () => void;
  onRemovePhoto: (i: number) => void;
  onSubmit: () => void;
}) {
  const C = useCelsius().color;
  const insets = useSafeAreaInsets();
  const allFilled = useMemo(
    () => po.items.every((item) => (received[item.id]?.qty ?? "") !== ""),
    [po.items, received],
  );
  const hasPhoto = photos.length > 0;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View className="flex-1 bg-bg">
        {/* Sticky PO header, paddingTop clears the status bar / Dynamic
            Island so the close button is always tappable. */}
        <View
          className="flex-row items-center justify-between border-b border-line bg-bg px-5 pb-4"
          style={{ paddingTop: insets.top + 12 }}
        >
          <View className="flex-1">
            <Text className="text-base font-body-semi text-text">
              {po.supplier}
            </Text>
            <Text className="text-xs font-body text-text-3">{po.orderNumber}</Text>
          </View>
          <Pressable
            onPress={onBack}
            className="h-11 w-11 items-center justify-center rounded-full bg-sunken"
          >
            <X color={C["text-2"]} size={16} />
          </Pressable>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pt-4"
          contentContainerStyle={{ paddingBottom: 96 }}
          keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
          {/* Items */}
          <View className="gap-2">
            {po.items.map((item) => {
              const r = received[item.id];
              const num = parseFloat(r?.qty ?? "");
              const expected = expectedNow(item);
              const prior = item.receivedSoFarQty ?? 0;
              const isMatch = !isNaN(num) && num === expected;
              const isShort = !isNaN(num) && num < expected;
              const isOver = !isNaN(num) && num > expected;
              return (
                <View
                  key={item.id}
                  className={`rounded-2xl border bg-surface p-3 ${
                    isShort
                      ? "border-danger"
                      : isOver
                        ? "border-warn"
                        : isMatch
                          ? "border-ok"
                          : "border-line"
                  }`}
                >
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-base font-body-medium text-text">
                        {item.product}
                      </Text>
                      <Text className="text-xs font-body text-text-3">
                        {prior > 0
                          ? `Balance ${expected} of ${item.orderedOriginalQty ?? item.quantity} (${prior} received)`
                          : `Ordered ${item.quantity}`}{" "}
                        {item.uom} · RM{" "}
                        {Number(item.unitPrice ?? 0).toFixed(2)}/{item.uom}
                      </Text>
                    </View>
                    {isMatch ? (
                      <Check color={C["ok-text"]} size={20} />
                    ) : isShort ? (
                      <View className="rounded-full bg-danger-soft px-2 py-0.5">
                        <Text className="text-xs font-body-bold text-danger-text">
                          Short {(expected - num).toFixed(0)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View className="mt-3 flex-row items-center gap-2">
                    <Pressable
                      onPress={() => onStepQty(item.id, -1, expected)}
                      className="h-11 w-11 items-center justify-center rounded-xl bg-sunken active:opacity-80"
                    >
                      <Text className="text-xl font-display text-text">−</Text>
                    </Pressable>
                    <TextInput
                      value={r?.qty ?? ""}
                      onChangeText={(t) => onUpdateQty(item.id, t)}
                      keyboardType="decimal-pad"
                      className="h-11 min-w-24 flex-1 rounded-xl border border-line bg-surface px-3 text-center text-base font-body-bold text-text tabular-nums"
                    />
                    <Pressable
                      onPress={() => onStepQty(item.id, 1, expected)}
                      className="h-11 w-11 items-center justify-center rounded-xl bg-sunken active:opacity-80"
                    >
                      <Text className="text-xl font-display text-text">+</Text>
                    </Pressable>
                    <Text className="text-xs font-body text-text-3">
                      {item.uom}
                    </Text>
                    {!isMatch ? (
                      <Pressable
                        onPress={() =>
                          onUpdateQty(item.id, String(expected))
                        }
                        className="ml-auto rounded-full bg-ok-soft px-2 py-1"
                      >
                        <Text className="text-xs font-body-bold text-ok-text">
                          Match
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {(isShort || isOver) ? (
                    <TextInput
                      value={r?.discrepancyReason ?? ""}
                      onChangeText={(t) => onSetReason(item.id, t)}
                      placeholder="Reason for discrepancy…"
                      placeholderTextColor={C["text-3"]}
                      className="mt-2 h-10 rounded-xl border border-line bg-surface px-3 text-sm font-body text-text"
                    />
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Invoice photos */}
          <View className="mt-5">
            <Text className="mb-2 text-sm font-body-semi text-text-2">
              Invoice photo
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {photos.map((url, i) => (
                <View key={i} className="relative">
                  <Image
                    source={{ uri: url }}
                    style={{ width: 80, height: 80, borderRadius: 12 }}
                  />
                  <Pressable
                    onPress={() => onRemovePhoto(i)}
                    hitSlop={12}
                    className="absolute -right-1 -top-1 h-6 w-6 items-center justify-center rounded-full bg-black/70"
                  >
                    <X color={C["on-hero"]} size={12} />
                  </Pressable>
                </View>
              ))}
              {uploadingPhoto ? (
                <View
                  className="items-center justify-center rounded-xl border-2 border-dashed border-line-2"
                  style={{ width: 80, height: 80 }}
                >
                  <ActivityIndicator color={C["text-3"]} size="small" />
                </View>
              ) : (
                <Pressable
                  onPress={onOpenCamera}
                  className="items-center justify-center rounded-xl border-2 border-dashed border-line active:bg-sunken"
                  style={{ width: 80, height: 80 }}
                >
                  <Camera color={C["text-3"]} size={20} />
                  <Text className="mt-1 text-xs font-body text-text-3">
                    Add
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </ScrollView>

        {/* Pinned bottom submit */}
        <View
          style={{ paddingBottom: 12 }}
          className="absolute inset-x-0 bottom-0 border-t border-line bg-bg px-5 pt-3"
        >
          {!hasPhoto ? (
            <View className="mb-2 flex-row items-center gap-2 rounded-xl bg-warn-soft px-3 py-2">
              <AlertTriangle color={C.warn} size={16} />
              <Text className="flex-1 text-xs font-body text-warn-text">
                Photo the invoice or delivery order first. A receiving
                cannot be confirmed without it.
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={onSubmit}
            disabled={!allFilled || !hasPhoto || submitting}
            className={`h-16 items-center justify-center rounded-2xl ${
              allFilled && hasPhoto && !submitting ? "bg-ink" : "bg-ink opacity-40"
            }`}
          >
            {submitting ? (
              <ActivityIndicator color={C["on-ink"]} />
            ) : (
              <Text className="text-base font-body-bold text-on-ink">
                {hasPhoto ? "Confirm receiving" : "Add a photo to confirm"}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function fmtRelative(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}
