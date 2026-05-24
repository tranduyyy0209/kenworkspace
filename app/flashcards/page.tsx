"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "react-toastify";
import {
    createFlashcardSet,
    deleteFlashcard,
    deleteFlashcardSet,
    FlashcardMoveConflictError,
    getAllFlashcards,
    getFlashcardSets,
    getFlashcardsBySet,
    moveFlashcardToSet,
    setFlashcardPinned,
    updateFlashcard,
    updateFlashcardSet,
    type Flashcard,
    type FlashcardSet,
    type FlashcardWithSetName,
} from "@/lib/flashcard-storage";
import { FlashcardAllCardsView } from "@/components/flashcards/FlashcardAllCardsView";
import { FlashcardCardItem } from "@/components/flashcards/FlashcardCardItem";
import {
    FLASHCARD_ALL_SET_ID,
    isFlashcardAllSetId,
} from "@/lib/flashcard-all-set";
import { FlashcardSetsSidebar } from "@/components/flashcards/FlashcardSetsSidebar";
import { FlashcardsSubnav } from "@/components/flashcards/FlashcardsSubnav";
import {
    displaySetNameInTopicGroup,
    resolveSetTopic,
} from "@/lib/flashcard-set-topics";
import { Layers, NotebookText, Phone, Plus, Sparkles } from "lucide-react";
import { VocabAiTutorPanel } from "@/components/flashcards/VocabAiTutorPanel";
import { FlashcardOrganizeAllModal } from "@/components/flashcards/FlashcardOrganizeAllModal";
import { FlashcardTidyModal } from "@/components/flashcards/FlashcardTidyModal";
import { useI18n } from "@/components/i18n-provider";
import { AddFlashcardModal } from "@/components/ielts";
const KindleImportModal = dynamic(
  () => import("@/components/kindle-import-modal").then((m) => m.KindleImportModal),
  { ssr: false },
);
export default function FlashcardsPage() {
    const { t } = useI18n();
    const [sets, setSets] = useState<FlashcardSet[]>([]);
    const [selectedSetId, setSelectedSetId] = useState<string | null>(
        FLASHCARD_ALL_SET_ID,
    );
    const [cards, setCards] = useState<Flashcard[]>([]);
    const [allCards, setAllCards] = useState<FlashcardWithSetName[]>([]);
    const [editingSetId, setEditingSetId] = useState<string | null>(null);
    const [editingName, setEditingName] = useState("");
    const [showAddModal, setShowAddModal] = useState(false);
    const [openMenuId, setOpenMenuId] = useState<string | null>(null);
    const [isAddingSet, setIsAddingSet] = useState(false);
    const [newSetName, setNewSetName] = useState("");
    const [editingCard, setEditingCard] = useState<{
        id: string;
        word: string;
        definition: string;
        example: string;
        ipa: string;
    } | null>(null);
    const [savingCard, setSavingCard] = useState(false);
    const [movingCardId, setMovingCardId] = useState<string | null>(null);
    const [moveTargetSetId, setMoveTargetSetId] = useState("");
    const [movingCardBusy, setMovingCardBusy] = useState(false);
    const [showKindleImport, setShowKindleImport] = useState(false);
    const [showTidyModal, setShowTidyModal] = useState(false);
    const [showOrganizeAll, setShowOrganizeAll] = useState(false);
    const [showVocabAiTutor, setShowVocabAiTutor] = useState(false);
    useEffect(() => {
        getFlashcardSets().then((loaded) => {
            setSets(loaded);
            setSelectedSetId((prev) => {
                if (loaded.length === 0)
                    return null;
                if (
                    prev === null ||
                    isFlashcardAllSetId(prev) ||
                    loaded.some((s) => s.id === prev)
                ) {
                    return prev ?? FLASHCARD_ALL_SET_ID;
                }
                return FLASHCARD_ALL_SET_ID;
            });
        });
    }, []);
    useEffect(() => {
        setMovingCardId(null);
        if (!selectedSetId) {
            setCards([]);
            setAllCards([]);
            return;
        }
        if (isFlashcardAllSetId(selectedSetId)) {
            void getAllFlashcards().then(setAllCards);
            setCards([]);
            return;
        }
        void getFlashcardsBySet(selectedSetId).then(setCards);
    }, [selectedSetId]);
    async function reloadSetsAndCards() {
        const loaded = await getFlashcardSets();
        setSets(loaded);
        if (isFlashcardAllSetId(selectedSetId)) {
            setAllCards(await getAllFlashcards());
            return;
        }
        if (selectedSetId) {
            setCards(await getFlashcardsBySet(selectedSetId));
        }
    }
    const isAllView = isFlashcardAllSetId(selectedSetId);
    const currentSet = isAllView
        ? undefined
        : sets.find((s) => s.id === selectedSetId);
    const currentTopic =
        currentSet &&
        resolveSetTopic(currentSet.name, currentSet.topic ?? null);
    const totalCards = sets.reduce((n, s) => n + (s.cardCount ?? 0), 0);
    function handleAddSet() {
        setNewSetName("");
        setIsAddingSet(true);
    }
    async function handleConfirmAddSet() {
        const name = newSetName.trim();
        if (!name) {
            setIsAddingSet(false);
            return;
        }
        try {
            const newSet = await createFlashcardSet(name);
            const loaded = await getFlashcardSets();
            setSets(loaded);
            setSelectedSetId(newSet.id);
            toast.success(t("toastSetCreated"));
        }
        catch {
            toast.error(t("toastVocabNotesError"));
        }
        finally {
            setIsAddingSet(false);
            setNewSetName("");
        }
    }
    function handleStartEditSet(set: FlashcardSet) {
        setEditingSetId(set.id);
        setEditingName(set.name);
    }
    async function handleSaveEditSet() {
        if (!editingSetId)
            return;
        const trimmed = editingName.trim();
        const prevName = sets.find((s) => s.id === editingSetId)?.name ?? "";
        if (!trimmed || trimmed === prevName) {
            setEditingSetId(null);
            return;
        }
        try {
            await updateFlashcardSet(editingSetId, trimmed);
            const loaded = await getFlashcardSets();
            setSets(loaded);
            setEditingSetId(null);
            toast.success(t("toastSetRenamed"));
        }
        catch {
            toast.error(t("toastVocabNotesError"));
        }
    }
    async function handleTogglePin(set: FlashcardSet) {
        const willPin = !set.pinned;
        try {
            const updated = await setFlashcardPinned(set.id, willPin);
            if (!updated)
                return;
            const loaded = await getFlashcardSets();
            setSets(loaded);
            setSelectedSetId((prev) => prev ?? updated.id);
            toast.success(t(willPin ? "toastSetPinned" : "toastSetUnpinned"));
        }
        catch {
            toast.error(t("toastVocabNotesError"));
        }
    }
    async function handleDeleteSet(setId: string) {
        try {
            await deleteFlashcardSet(setId);
            const next = await getFlashcardSets();
            setSets(next);
            const nextTotal = next.reduce((n, s) => n + (s.cardCount ?? 0), 0);
            if (selectedSetId === setId)
                setSelectedSetId(
                    nextTotal > 0
                        ? FLASHCARD_ALL_SET_ID
                        : (next[0]?.id ?? null),
                );
            setEditingSetId(null);
            toast.success(t("toastSetDeleted"));
        }
        catch {
            toast.error(t("toastVocabNotesError"));
        }
    }
    async function handleDeleteCard(id: string) {
        try {
            await deleteFlashcard(id);
            await reloadSetsAndCards();
            toast.success(t("toastCardDeleted"));
        }
        catch {
            toast.error(t("toastVocabNotesError"));
        }
    }
    async function handleSaveCard() {
        if (!editingCard)
            return;
        setSavingCard(true);
        try {
            await updateFlashcard(
                editingCard.id,
                editingCard.word,
                editingCard.definition,
                editingCard.example,
                editingCard.ipa,
            );
            await reloadSetsAndCards();
            setEditingCard(null);
            toast.success(t("toastCardUpdated"));
        }
        catch {
            toast.error(t("toastVocabNotesError"));
        }
        finally {
            setSavingCard(false);
        }
    }
    function openMovePanel(cardId: string, cardSetId?: string) {
        const excludeId = isAllView ? cardSetId : selectedSetId;
        const other = sets.filter((s) => s.id !== excludeId);
        if (other.length === 0) {
            toast.info(t("flashcardMoveNoOtherSets"));
            return;
        }
        setMovingCardId(cardId);
        setMoveTargetSetId(other[0]!.id);
    }
    async function handleConfirmMoveCard(cardId: string) {
        if (!moveTargetSetId)
            return;
        setMovingCardBusy(true);
        try {
            const moved = await moveFlashcardToSet(cardId, moveTargetSetId);
            if (!moved) {
                toast.error(t("toastVocabNotesError"));
                return;
            }
            const targetName = sets.find((s) => s.id === moveTargetSetId)?.name ?? "";
            setMovingCardId(null);
            await reloadSetsAndCards();
            toast.success(t("toastCardMoved").replace("{set}", targetName));
        }
        catch (e) {
            if (e instanceof FlashcardMoveConflictError) {
                toast.error(t("flashcardMoveDuplicateWord"));
            }
            else {
                toast.error(t("toastVocabNotesError"));
            }
        }
        finally {
            setMovingCardBusy(false);
        }
    }
    return (<div className="w-full min-w-0 px-4 py-8">
      
      <h1 className="mb-4 flex items-center gap-2.5 text-2xl font-bold text-zinc-900 no-underline decoration-transparent dark:text-zinc-100">
        <NotebookText className="h-6 w-6"/>
        {t("ieltsVocabNotes")}
      </h1>

      <FlashcardsSubnav />

      {totalCards > 0 ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
              {t("vocabAiTutorOpen")}
            </p>
            <p className="mt-0.5 text-xs text-emerald-900/80 dark:text-emerald-200/80">
              {t("vocabAiTutorOpenHint")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void getAllFlashcards().then((loaded) => {
                setAllCards(loaded);
                setShowVocabAiTutor(true);
              });
            }}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600"
          >
            <Phone className="h-4 w-4" />
            {t("vocabAiTutorOpen")}
          </button>
        </div>
      ) : null}

      {sets.length === 0 ? (<div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white py-20 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <Layers className="mb-4 h-10 w-10 text-zinc-300 dark:text-zinc-600"/>
          <p className="mb-1 text-base font-semibold text-zinc-700 dark:text-zinc-300">
            {t("noSetsYet")}
          </p>
          <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
            {t("createFirstSetHint")}
          </p>
          {!isAddingSet ? (<button type="button" onClick={handleAddSet} className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
              <Plus className="h-4 w-4"/>
              {t("createFirstSet")}
            </button>) : (<div className="w-full max-w-sm px-2 text-left">
              <input type="text" value={newSetName} onChange={(e) => setNewSetName(e.target.value)} onKeyDown={(e) => {
                if (e.key === "Enter")
                  handleConfirmAddSet();
                if (e.key === "Escape") {
                  setIsAddingSet(false);
                  setNewSetName("");
                }
              }} placeholder={t("newSet")} className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100" autoFocus/>
              <p className="mt-1 text-[11px] text-zinc-400">{t("enterToSaveEscToCancel")}</p>
            </div>)}
        </div>) : (<div className="flex w-full min-w-0 flex-col gap-6 sm:flex-row sm:items-start">
          
          <FlashcardSetsSidebar
            sets={sets}
            selectedSetId={selectedSetId}
            totalCards={totalCards}
            isAddingSet={isAddingSet}
            newSetName={newSetName}
            editingSetId={editingSetId}
            editingName={editingName}
            openMenuId={openMenuId}
            onSelectSet={setSelectedSetId}
            onAddSet={handleAddSet}
            onOrganizeAll={() => setShowOrganizeAll(true)}
            onNewSetNameChange={setNewSetName}
            onConfirmAddSet={() => void handleConfirmAddSet()}
            onCancelAddSet={() => {
              setIsAddingSet(false);
              setNewSetName("");
            }}
            onEditingNameChange={setEditingName}
            onSaveEditSet={() => void handleSaveEditSet()}
            onCancelEditSet={() => setEditingSetId(null)}
            onStartEditSet={handleStartEditSet}
            onTogglePin={(s) => void handleTogglePin(s)}
            onDeleteSet={(id) => void handleDeleteSet(id)}
            onOpenMenu={setOpenMenuId}
          />

          
          <div className="min-w-0 w-full flex-1">
            {(isAllView || currentSet) && (<>
                
                <div className="mb-4 w-full border-b border-zinc-200 pb-3 dark:border-zinc-800">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                        {isAllView
                          ? t("flashcardAllSetsName")
                          : displaySetNameInTopicGroup(
                              currentSet!.name,
                              currentTopic ?? "other",
                            )}
                      </h2>
                      <p className="mt-0.5 text-sm text-zinc-400 dark:text-zinc-500">
                        {isAllView
                          ? t("flashcardAllHeaderMeta").replace(
                              "{cards}",
                              String(totalCards),
                            )
                          : cards.length === 0
                            ? t("noCardsInSet")
                            : t("flashcardSetHeaderMeta").replace(
                                "{cards}",
                                String(cards.length),
                              )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {!isAllView && cards.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => setShowTidyModal(true)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                          title="Review rename or move suggestions for this collection"
                        >
                          <Sparkles className="h-4 w-4 text-amber-600" />
                          Tidy up
                        </button>
                      )}
                      {!isAllView ? (
                        <>
                      <button type="button" onClick={() => setShowKindleImport(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50" title="Import from Kindle">
                        📚 Kindle
                      </button>
                      {cards.length > 0 && (<button type="button" onClick={() => setShowAddModal(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
                          <Plus className="h-4 w-4"/>
                          {t("addNewFlashcard")}
                        </button>)}
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>

                {isAllView ? (
                  <FlashcardAllCardsView
                    cards={allCards}
                    sets={sets}
                    editingCard={editingCard}
                    savingCard={savingCard}
                    movingCardId={movingCardId}
                    moveTargetSetId={moveTargetSetId}
                    movingCardBusy={movingCardBusy}
                    onStartEdit={(c) => {
                      setMovingCardId(null);
                      setEditingCard({
                        id: c.id,
                        word: c.word,
                        definition: c.definition,
                        example: c.example,
                        ipa: c.ipa ?? "",
                      });
                    }}
                    onCancelEdit={() => setEditingCard(null)}
                    onSaveEdit={() => void handleSaveCard()}
                    onEditChange={(patch) =>
                      setEditingCard((prev) =>
                        prev ? { ...prev, ...patch } : prev,
                      )
                    }
                    onDelete={(id) => {
                      if (confirm(t("confirmDeleteCard")))
                        void handleDeleteCard(id);
                    }}
                    onToggleMove={(id) => {
                      if (movingCardId === id) setMovingCardId(null);
                      else {
                        const card = allCards.find((c) => c.id === id);
                        openMovePanel(id, card?.setId);
                      }
                    }}
                    onMoveTargetChange={setMoveTargetSetId}
                    onConfirmMove={(id) => void handleConfirmMoveCard(id)}
                    onCancelMove={() => setMovingCardId(null)}
                  />
                ) : cards.length === 0 ? (<div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
                    <Layers className="mb-4 h-10 w-10 text-zinc-300 dark:text-zinc-600"/>
                    <p className="mb-1 text-base font-semibold text-zinc-700 dark:text-zinc-300">
                      {t("noFlashcardsYet")}
                    </p>
                    <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
                      {t("createFirstCardHint")}
                    </p>
                    <div className="flex flex-col items-center gap-2 sm:flex-row">
                      <button type="button" onClick={() => setShowKindleImport(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50">
                        📚 Import from Kindle
                      </button>
                      <button type="button" onClick={() => setShowAddModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
                        <Plus className="h-4 w-4"/>
                        {t("addNewFlashcard")}
                      </button>
                    </div>
                  </div>) : (<>
                    <ul className="w-full space-y-2">
                      {cards.map((c) => (
                        <FlashcardCardItem
                          key={c.id}
                          card={c}
                          isEditing={editingCard?.id === c.id}
                          editingCard={editingCard}
                          savingCard={savingCard}
                          movingCardId={movingCardId}
                          moveTargetSetId={moveTargetSetId}
                          movingCardBusy={movingCardBusy}
                          otherSets={sets.filter((s) => s.id !== selectedSetId)}
                          onStartEdit={() => {
                            setMovingCardId(null);
                            setEditingCard({
                              id: c.id,
                              word: c.word,
                              definition: c.definition,
                              example: c.example,
                              ipa: c.ipa ?? "",
                            });
                          }}
                          onCancelEdit={() => setEditingCard(null)}
                          onSaveEdit={() => void handleSaveCard()}
                          onEditChange={(patch) =>
                            setEditingCard((prev) =>
                              prev ? { ...prev, ...patch } : prev,
                            )
                          }
                          onDelete={() => {
                            if (confirm(t("confirmDeleteCard")))
                              void handleDeleteCard(c.id);
                          }}
                          onToggleMove={() => {
                            if (movingCardId === c.id) setMovingCardId(null);
                            else openMovePanel(c.id);
                          }}
                          onMoveTargetChange={setMoveTargetSetId}
                          onConfirmMove={() => void handleConfirmMoveCard(c.id)}
                          onCancelMove={() => setMovingCardId(null)}
                        />
                      ))}
                    </ul>
                  </>)}
              </>)}
          </div>
        </div>)}

      {showAddModal && (<AddFlashcardModal initialWord="" onClose={() => setShowAddModal(false)} onSaved={async () => {
                await reloadSetsAndCards();
                toast.success(t("toastCardAdded"));
            }}/>)}
      {showKindleImport && currentSet && (
        <KindleImportModal
          setId={currentSet.id}
          setName={currentSet.name}
          onClose={() => setShowKindleImport(false)}
          onImported={async (count) => {
            setShowKindleImport(false);
            await reloadSetsAndCards();
            toast.success(`Imported ${count} highlight${count !== 1 ? "s" : ""} from Kindle`);
          }}
        />
      )}
      {showTidyModal && currentSet && cards.length >= 2 && (
        <FlashcardTidyModal
          set={currentSet}
          cards={cards}
          onClose={() => setShowTidyModal(false)}
          onApplied={() => void reloadSetsAndCards()}
        />
      )}
      {showOrganizeAll && sets.length >= 1 && totalCards >= 2 && (
        <FlashcardOrganizeAllModal
          setCount={sets.length}
          cardCount={totalCards}
          onClose={() => setShowOrganizeAll(false)}
          onApplied={() => void reloadSetsAndCards()}
        />
      )}
      <VocabAiTutorPanel
        open={showVocabAiTutor}
        onClose={() => setShowVocabAiTutor(false)}
        allCards={allCards}
      />
    </div>);
}
