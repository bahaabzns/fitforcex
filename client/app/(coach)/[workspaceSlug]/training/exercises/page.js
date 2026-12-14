"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Trash2, Dumbbell, BicepsFlexed, ListChecks, SlidersHorizontal, X } from "lucide-react";
import api from "@/lib/axios";
import DataTable from "@/app/components/DataTable";
import ImagePreview from "@/app/components/ImagePreview";
import Modal, { ModalFooter } from "@/app/components/Modal";
import ActionBar from "@/app/components/ActionBar";
import { FieldLabel } from "@/app/components/Field";
import ExerciseFormModal from "@/app/components/training/ExerciseFormModal";
import { Button } from "@heroui/react/button";
import { Tooltip } from "@heroui/react/tooltip";
import { Skeleton } from "@heroui/react/skeleton";
import { Separator } from "@heroui/react/separator";
import { Select } from "@heroui/react/select";
import { ListBox } from "@heroui/react/list-box";
import { Checkbox } from "@heroui/react/checkbox";
import { EXERCISE_CATEGORIES, DEFAULT_CATEGORY, CATEGORY_CONFIG, CATEGORY_LABEL_KEY, METRIC_LABEL_KEY, categoryOf, trackedMetricsOf } from "@/utils/exerciseTrackingTypes";
import { usePageTitle } from "@/hooks/usePageTitle";
import TriggerInsightBanner from "@/app/components/insights/TriggerInsightBanner";

const LIBRARY_API = "/api/training/exercise-library";
const HTTP_FORBIDDEN = 403;
const NONE_KEY = "__none__"; // Select needs a real key for the "None" choice

export default function ExerciseLibraryPage() {
    const t = useTranslations("exercises");
    const tCommon = useTranslations("common");
    usePageTitle(t('pageTitle'));
    const [items, setItems] = useState([]);
    const [muscleGroups, setMuscleGroups] = useState([]);
    const [equipments, setEquipments] = useState([]);
    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function load() {
            try {
                const [libraryRes, groupsRes, equipRes] = await Promise.all([
                    api.get("/api/training/exercise-library"),
                    api.get("/api/training/muscle-groups"),
                    api.get("/api/training/equipments"),
                ]);
                setItems(libraryRes.data ?? []);
                setMuscleGroups(groupsRes.data ?? []);
                setEquipments(equipRes.data ?? []);
            } catch (error) {
                console.error("Failed to load exercise library:", error);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    // Bulk actions (row selection → floating action bar). Single-row delete goes
    // through the same confirmation modal, with a list of one.
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [filteredItems, setFilteredItems] = useState([]);
    const [editField, setEditField] = useState(null); // "muscle_group" | "equipment" | null
    const [editValue, setEditValue] = useState("");
    const [trackingDraft, setTrackingDraft] = useState(null); // { tracking_type, tracked_metrics } | null
    const [deleteIds, setDeleteIds] = useState(null);
    const [usage, setUsage] = useState(null); // null = still checking, false = check failed
    const [working, setWorking] = useState(false);
    const [actionError, setActionError] = useState("");
    const usageRequest = useRef(0);

    // Server message when there is one; otherwise the generic text plus the technical reason
    // (e.g. "Network Error"), so a failure that never reached the API can be told apart.
    const errorMessage = (error) => {
        console.error("Exercise library action failed:", error);
        if (error?.response?.status === HTTP_FORBIDDEN) return t("bulkNoPermission");
        if (error?.response?.data?.error) return error.response.data.error;
        return error?.message ? `${t("bulkError")} (${error.message})` : t("bulkError");
    };

    const openEditModal = (field) => { setActionError(""); setEditValue(""); setEditField(field); };

    const openTrackingModal = () => { setActionError(""); setTrackingDraft({ tracking_type: DEFAULT_CATEGORY, tracked_metrics: [] }); };

    const toggleMetric = (metric, isSelected) => setTrackingDraft((prev) => ({
        ...prev,
        tracked_metrics: isSelected
            ? [...prev.tracked_metrics, metric]
            : prev.tracked_metrics.filter((m) => m !== metric),
    }));

    // Writes `changes` to every selected exercise; `updates` is how each row looks afterwards.
    async function applyBulkUpdate(changes, updates, close) {
        setWorking(true);
        setActionError("");
        try {
            await api.put(`${LIBRARY_API}/bulk-update`, { ids: [...selectedIds], ...changes });
            setItems((prev) => prev.map((item) => selectedIds.has(item.id) ? { ...item, ...updates } : item));
            setSelectedIds(new Set());
            close();
        } catch (error) {
            setActionError(errorMessage(error));
        } finally {
            setWorking(false);
        }
    }

    // Deleting an exercise also unlinks it from training plans that use it, so ask the
    // server how much that is before the coach confirms.
    async function openDeleteModal(ids) {
        const requestId = ++usageRequest.current;
        setActionError("");
        setUsage(null);
        setDeleteIds(ids);
        try {
            const response = await api.post(`${LIBRARY_API}/bulk-usage`, { ids });
            if (requestId === usageRequest.current) setUsage(response.data);
        } catch (error) {
            if (requestId === usageRequest.current) setUsage(false);
        }
    }

    async function handleConfirmDelete() {
        setWorking(true);
        setActionError("");
        const removed = new Set(deleteIds);
        try {
            await api.delete(LIBRARY_API, { data: { ids: deleteIds } });
            setItems((prev) => prev.filter((item) => !removed.has(item.id)));
            setSelectedIds((prev) => new Set([...prev].filter((id) => !removed.has(id))));
            setDeleteIds(null);
        } catch (error) {
            setActionError(errorMessage(error));
        } finally {
            setWorking(false);
        }
    }

    if (loading) {
        return (
            <div className="p-8 flex flex-col gap-4">
                <Skeleton className="h-9 w-48 rounded-lg" />
                {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 rounded-lg" />)}
            </div>
        );
    }

    const muscleGroupOptions = muscleGroups.map((g) => g.name_en);
    const equipmentOptions = equipments.map((g) => g.name_en);

    const editOptions = editField === "equipment" ? equipments : muscleGroups;
    const editLabel = editField === "equipment" ? t("columnEquipment") : t("columnMuscleGroup");
    const deleteCount = deleteIds?.length ?? 0;
    const singleDeleteName = deleteCount === 1 ? items.find((item) => item.id === deleteIds[0])?.name_en : null;
    const isUsed = !!usage && (usage.plan_entries > 0 || usage.alternatives > 0);

    const columns = [
        {
            key: "thumbnail_path",
            label: t("columnThumbnail"),
            render: (row) =>
                row.thumbnail_path ? (
                    <ImagePreview src={row.thumbnail_path} alt={row.name_en} title={row.name_en}>
                        <div className="relative w-12 h-12 rounded bg-secondary overflow-hidden">
                            <img
                                src={row.thumbnail_path}
                                alt={row.name_en}
                                className="absolute inset-0 w-full h-full object-cover"
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                        </div>
                    </ImagePreview>
                ) : (
                    <div className="relative w-12 h-12 rounded bg-secondary flex items-center justify-center shrink-0 text-muted-foreground overflow-hidden">
                        <span className="text-xs">—</span>
                    </div>
                ),
        },
        { key: "name_en", label: t("columnNameEn"), filterType: "text", sortable: true },
        { key: "name_ar", label: t("columnNameAr"), render: (row) => <span dir="rtl">{row.name_ar || "—"}</span> },
        { key: "muscle_group", label: t("columnMuscleGroup"), filterType: "multi", options: muscleGroupOptions, sortable: true },
        { key: "equipment", label: t("columnEquipment"), filterType: "multi", options: equipmentOptions, sortable: true },
        {
            key: "tracking_type",
            label: t("columnTracking"),
            filterType: "multi",
            options: EXERCISE_CATEGORIES,
            optionLabel: (category) => t(CATEGORY_LABEL_KEY[category]),
            filterValue: categoryOf,
            sortable: true,
            render: (row) => {
                const metrics = trackedMetricsOf(row).map((metric) => t(METRIC_LABEL_KEY[metric]));
                return (
                    <div className="flex flex-col">
                        <span className="text-sm">{t(CATEGORY_LABEL_KEY[categoryOf(row)])}</span>
                        {metrics.length > 0 && <span className="text-xs text-muted-foreground">{metrics.join(" · ")}</span>}
                    </div>
                );
            },
        },
        {
            key: "instructions_en",
            label: t("columnInstructions"),
            render: (row) => (
                <span className="text-sm text-muted-foreground line-clamp-2">{row.instructions_en || "—"}</span>
            ),
        },
        {
            key: "actions",
            label: t("columnActions"),
            cardPriority: "hidden",
            render: (row) => (
                <div className="flex items-center gap-1">
                    <Tooltip>
                        <Button isIconOnly size="sm" variant="ghost" aria-label={t("editButton")} onClick={() => setEditing(row)}>
                            <Pencil className="h-4 w-4" />
                        </Button>
                        <Tooltip.Content>{t("editButton")}</Tooltip.Content>
                    </Tooltip>
                    <Tooltip>
                        <Button isIconOnly size="sm" variant="ghost" aria-label={t("deleteButton")} className="text-destructive hover:text-red-700" onClick={() => openDeleteModal([row.id])}>
                            <Trash2 className="h-4 w-4" />
                        </Button>
                        <Tooltip.Content>{t("deleteButton")}</Tooltip.Content>
                    </Tooltip>
                </div>
            ),
        },
    ];

    return (
        <div className="p-8 flex flex-col gap-6">
            <div>
                <h1 className="text-3xl font-bold">{t("pageTitle")}</h1>
                <p className="text-sm text-muted-foreground mt-1">{t("pageSubtitle")}</p>
            </div>

            <TriggerInsightBanner
                triggerEvent="first_custom_exercise_added"
                checkUrl="/api/insights/prompts/for-trigger/first_custom_exercise_added"
                respondUrlPrefix="/api/insights/prompts"
                dismissUrlPrefix="/api/insights/prompts"
            />

            <ExerciseFormModal
                open={showForm}
                onClose={() => setShowForm(false)}
                muscleGroups={muscleGroups}
                equipments={equipments}
                onCreated={(exercise) => setItems((prev) => [exercise, ...prev])}
            />

            <ExerciseFormModal
                open={!!editing}
                onClose={() => setEditing(null)}
                exerciseToEdit={editing}
                muscleGroups={muscleGroups}
                equipments={equipments}
                onUpdated={(exercise) =>
                    setItems((prev) => prev.map((item) => (item.id === exercise.id ? exercise : item)))
                }
            />

            <DataTable
                columns={columns}
                data={items}
                rowKey="id"
                scrollable
                selectable
                selectedKeys={selectedIds}
                onSelectionChange={setSelectedIds}
                onFilteredDataChange={setFilteredItems}
                mobileListView
                quickSearch={{ fields: ["name_en", "name_ar", "muscle_group", "equipment"], placeholder: t("searchPlaceholder") }}
                emptyState={{
                    icon: Dumbbell,
                    title: t("emptyTitle"),
                    description: t("emptyHint"),
                    action: { label: t("addButton"), onPress: () => setShowForm(true) },
                }}
                toolbarEnd={<Button variant="primary" onClick={() => setShowForm(true)}>{t("addButton")}</Button>}
            />

            <Modal open={!!editField} onClose={() => setEditField(null)} title={t("bulkSetTitle", { field: editLabel })}>
                <div className="flex flex-col gap-4 px-1 py-1">
                    <p className="text-sm">{t("bulkSetBody", { count: selectedIds.size })}</p>
                    <div className="flex flex-col gap-1.5">
                        <FieldLabel>{editLabel}</FieldLabel>
                        <Select
                            variant="secondary"
                            fullWidth
                            aria-label={editLabel}
                            value={editValue || NONE_KEY}
                            onChange={(key) => setEditValue(key === NONE_KEY ? "" : key)}
                        >
                            <Select.Trigger>
                                <Select.Value />
                                <Select.Indicator />
                            </Select.Trigger>
                            <Select.Popover>
                                <ListBox>
                                    <ListBox.Item id={NONE_KEY} textValue={t("bulkNone")}>
                                        {t("bulkNone")}
                                        <ListBox.ItemIndicator />
                                    </ListBox.Item>
                                    {editOptions.map((option) => (
                                        <ListBox.Item key={option.id} id={option.name_en} textValue={option.name_en}>
                                            {option.name_en}{option.name_ar ? ` / ${option.name_ar}` : ""}
                                            <ListBox.ItemIndicator />
                                        </ListBox.Item>
                                    ))}
                                </ListBox>
                            </Select.Popover>
                        </Select>
                    </div>
                    {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
                    <ModalFooter>
                        <Button type="button" variant="ghost" onClick={() => setEditField(null)}>{tCommon("cancel")}</Button>
                        <Button type="button" variant="primary" onClick={() => applyBulkUpdate({ [editField]: editValue }, { [editField]: editValue || null }, () => setEditField(null))} isDisabled={working}>
                            {working ? t("bulkWorking") : t("bulkSetConfirm")}
                        </Button>
                    </ModalFooter>
                </div>
            </Modal>

            <Modal open={!!trackingDraft} onClose={() => setTrackingDraft(null)} title={t("bulkTrackingTitle")}>
                {trackingDraft && (
                    <div className="flex flex-col gap-4 px-1 py-1">
                        <p className="text-sm">{t("bulkTrackingBody", { count: selectedIds.size })}</p>
                        <div className="flex flex-col gap-1.5">
                            <FieldLabel hint={t("trackingTypeHint")}>{t("selectTrackingType")}</FieldLabel>
                            <Select
                                variant="secondary"
                                fullWidth
                                aria-label={t("selectTrackingType")}
                                value={trackingDraft.tracking_type}
                                // Each type has its own metrics, so switching clears the ticks.
                                onChange={(category) => setTrackingDraft({ tracking_type: category, tracked_metrics: [] })}
                            >
                                <Select.Trigger>
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover>
                                    <ListBox>
                                        {EXERCISE_CATEGORIES.map((category) => (
                                            <ListBox.Item key={category} id={category} textValue={t(CATEGORY_LABEL_KEY[category])}>
                                                {t(CATEGORY_LABEL_KEY[category])}
                                                <ListBox.ItemIndicator />
                                            </ListBox.Item>
                                        ))}
                                    </ListBox>
                                </Select.Popover>
                            </Select>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <FieldLabel hint={t("selectMetricsHint")}>{t("selectMetrics")}</FieldLabel>
                            <div className="flex flex-wrap gap-x-4 gap-y-2">
                                {CATEGORY_CONFIG[trackingDraft.tracking_type].selectableMetrics.map((metric) => (
                                    <Checkbox
                                        key={metric}
                                        variant="secondary"
                                        isSelected={trackingDraft.tracked_metrics.includes(metric)}
                                        onChange={(isSelected) => toggleMetric(metric, isSelected)}
                                    >
                                        <Checkbox.Control>
                                            <Checkbox.Indicator />
                                        </Checkbox.Control>
                                        <Checkbox.Content>{t(METRIC_LABEL_KEY[metric])}</Checkbox.Content>
                                    </Checkbox>
                                ))}
                            </div>
                        </div>
                        <p className="text-sm text-amber-500">
                            {trackingDraft.tracking_type === "time_based" && trackingDraft.tracked_metrics.length === 0
                                ? t("bulkTrackingNoMetrics")
                                : t("bulkTrackingWarning")}
                        </p>
                        {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
                        <ModalFooter>
                            <Button type="button" variant="ghost" onClick={() => setTrackingDraft(null)}>{tCommon("cancel")}</Button>
                            <Button type="button" variant="primary" onClick={() => applyBulkUpdate(trackingDraft, trackingDraft, () => setTrackingDraft(null))} isDisabled={working}>
                                {working ? t("bulkWorking") : t("bulkSetConfirm")}
                            </Button>
                        </ModalFooter>
                    </div>
                )}
            </Modal>

            <Modal open={!!deleteIds} onClose={() => setDeleteIds(null)} title={t("deleteTitle", { count: deleteCount })}>
                <div className="flex flex-col gap-4 px-1 py-1">
                    <p className="text-sm">
                        {singleDeleteName
                            ? t("deleteBodySingle", { name: singleDeleteName })
                            : t("deleteBody", { count: deleteCount })}
                    </p>
                    <p className="text-sm" aria-live="polite">
                        {usage === null && <span className="text-muted-foreground">{t("deleteChecking")}</span>}
                        {usage === false && <span className="text-amber-500">{t("deleteUsageUnknown")}</span>}
                        {usage && (isUsed
                            ? <span className="text-amber-500">{t("deleteUsage", { entries: usage.plan_entries, plans: usage.plans, alternatives: usage.alternatives })}</span>
                            : <span className="text-muted-foreground">{t("deleteUnused")}</span>)}
                    </p>
                    {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
                    <ModalFooter>
                        <Button type="button" variant="ghost" onClick={() => setDeleteIds(null)}>{tCommon("cancel")}</Button>
                        <Button type="button" variant="danger" onClick={handleConfirmDelete} isDisabled={working || usage === null}>
                            {working ? t("bulkWorking") : t("deleteConfirm", { count: deleteCount })}
                        </Button>
                    </ModalFooter>
                </div>
            </Modal>

            {/* Floating bulk action bar — same component/pattern as the Food Items table. */}
            <ActionBar isOpen={selectedIds.size > 0} aria-label={t("selectedBar", { count: selectedIds.size })}>
                <ActionBar.Prefix>
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-default px-1.5 text-xs font-semibold text-foreground">
                        {selectedIds.size}
                    </span>
                    {filteredItems.length > selectedIds.size && (
                        <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set(filteredItems.map((item) => item.id)))}>
                            <ListChecks className="w-4 h-4" />
                            <span className="action-bar__label">{t("selectAllFiltered", { count: filteredItems.length })}</span>
                        </Button>
                    )}
                </ActionBar.Prefix>
                <Separator orientation="vertical" className="h-6" />
                <ActionBar.Content>
                    <Button variant="ghost" size="sm" onClick={() => openEditModal("muscle_group")}>
                        <BicepsFlexed className="w-4 h-4" />
                        <span className="action-bar__label">{t("columnMuscleGroup")}</span>
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEditModal("equipment")}>
                        <Dumbbell className="w-4 h-4" />
                        <span className="action-bar__label">{t("columnEquipment")}</span>
                    </Button>
                    <Button variant="ghost" size="sm" onClick={openTrackingModal}>
                        <SlidersHorizontal className="w-4 h-4" />
                        <span className="action-bar__label">{t("bulkTracking")}</span>
                    </Button>
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => openDeleteModal([...selectedIds])}>
                        <Trash2 className="w-4 h-4" />
                        <span className="action-bar__label">{t("deleteButton")}</span>
                    </Button>
                </ActionBar.Content>
                <Separator orientation="vertical" className="h-6" />
                <ActionBar.Suffix>
                    <Tooltip>
                        <Button isIconOnly variant="ghost" size="sm" aria-label={t("clearSelection")} onClick={() => setSelectedIds(new Set())}>
                            <X className="w-4 h-4" />
                        </Button>
                        <Tooltip.Content>{t("clearSelection")}</Tooltip.Content>
                    </Tooltip>
                </ActionBar.Suffix>
            </ActionBar>
        </div>
    );
}
