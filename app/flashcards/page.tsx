"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "react-toastify";
import {
    createFlashcardSet,
    deleteFlashcard,
    deleteFlashcardSet,
    FlashcardMoveConflictError,
    getFlashcardSets,
    getFlashcardsBySet,
    moveFlashcardToSet,
    setFlashcardPinned,
    updateFlashcard,
    updateFlashcardSet,
    type Flashcard,
    type FlashcardSet,
} from "@/lib/flashcard-storage";
import { FlashcardCardItem } from "@/components/flashcards/FlashcardCardItem";
import { FlashcardsSubnav } from "@/components/flashcards/FlashcardsSubnav";
import { Layers, MoreHorizontal, NotebookText, Pencil, Pin, Plus, Sparkles, Trash2 } from "lucide-react";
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
    const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
    const [cards, setCards] = useState<Flashcard[]>([]);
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
    useEffect(() => {
        getFlashcardSets().then((loaded) => {
            setSets(loaded);
            setSelectedSetId((prev) => {
                if (loaded.length === 0)
                    return prev;
                return prev ?? loaded[0]!.id;
            });
        });
    }, []);
    useEffect(() => {
        setMovingCardId(null);
        if (!selectedSetId) {
            setCards([]);
            return;
        }
        getFlashcardsBySet(selectedSetId).then(setCards);
    }, [selectedSetId]);
    async function reloadSetsAndCards() {
        const loaded = await getFlashcardSets();
        setSets(loaded);
        if (selectedSetId) {
            const next = await getFlashcardsBySet(selectedSetId);
            setCards(next);
        }
    }
    const currentSet = sets.find((s) => s.id === selectedSetId);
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
            if (selectedSetId === setId)
                setSelectedSetId(next[0]?.id ?? null);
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
            if (selectedSetId) {
                const next = await getFlashcardsBySet(selectedSetId);
                setCards(next);
            }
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
            if (selectedSetId) {
                const next = await getFlashcardsBySet(selectedSetId);
                setCards(next);
            }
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
    function openMovePanel(cardId: string) {
        const other = sets.filter((s) => s.id !== selectedSetId);
        if (other.length === 0) {
            toast.info(t("flashcardMoveNoOtherSets"));
            return;
        }
        setMovingCardId(cardId);
        setMoveTargetSetId(other[0]!.id);
    }
    async function handleConfirmMoveCard(cardId: string) {
        if (!moveTargetSetId || !selectedSetId)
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
            const next = await getFlashcardsBySet(selectedSetId);
            setCards(next);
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
          
          <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white sm:h-[calc(100vh-7rem)] sm:w-60 dark:border-zinc-800 dark:bg-zinc-900">
            
            <button type="button" onClick={handleAddSet} className="flex w-full shrink-0 items-center justify-between border-b border-zinc-100 px-3 py-2.5 text-left text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200">
              <span className="text-sm font-medium">{t("addSetTitle")}</span>
              <Plus className="h-4 w-4"/>
            </button>

            {sets.length >= 1 && totalCards >= 2 && (
              <button
                type="button"
                onClick={() => setShowOrganizeAll(true)}
                className="flex w-full shrink-0 items-center gap-2 border-b border-zinc-100 px-3 py-2.5 text-left text-sm font-medium text-amber-800 hover:bg-amber-50/80 dark:border-zinc-800 dark:text-amber-200 dark:hover:bg-amber-950/30"
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                Tidy up
              </button>
            )}

            
            {isAddingSet && (<div className="border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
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

            
            <ul className="flex-1 overflow-y-auto pb-1">
              {sets.map((s) => {
                const isActive = selectedSetId === s.id;
                return (<li key={s.id} className="group relative">
                    {editingSetId === s.id ? (<div className="px-3 py-2">
                        <input type="text" value={editingName} onChange={(e) => setEditingName(e.target.value)} onBlur={handleSaveEditSet} onKeyDown={(e) => {
                            if (e.key === "Enter")
                                handleSaveEditSet();
                            if (e.key === "Escape")
                                setEditingSetId(null);
                        }} className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100" autoFocus/>
                      </div>) : (<div className={`flex items-center ${isActive
                            ? "border-l-2 border-l-zinc-900 bg-zinc-100 dark:border-l-zinc-100 dark:bg-zinc-800"
                            : "border-l-2 border-l-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50"}`}>
                        <button type="button" onClick={() => setSelectedSetId(s.id)} className="min-w-0 flex-1 py-2.5 pl-3 pr-1 text-left">
                          <span className={`flex items-center gap-1.5 truncate text-sm ${isActive
                            ? "font-semibold text-zinc-900 dark:text-zinc-100"
                            : "font-medium text-zinc-700 dark:text-zinc-300"}`}>
                            {s.pinned && (<Pin className="h-3 w-3 shrink-0 fill-current text-amber-500"/>)}
                            {s.name}
                          </span>
                          {(s.cardCount ?? 0) > 0 && (
                            <span className="mt-0.5 block truncate text-[11px] text-zinc-400 dark:text-zinc-500">
                              {t("flashcardSetMeta").replace(
                                "{cards}",
                                String(s.cardCount ?? 0),
                              )}
                            </span>
                          )}
                        </button>

                        
                        <div className="relative pr-1">
                          <button type="button" onClick={() => setOpenMenuId(openMenuId === s.id ? null : s.id)} className={`rounded p-1.5 transition-opacity ${openMenuId === s.id
                            ? "opacity-100 text-zinc-700 dark:text-zinc-200"
                            : "opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"}`}>
                            <MoreHorizontal className="h-4 w-4"/>
                          </button>

                          
                          {openMenuId === s.id && (<>
                              <div className="fixed inset-0 z-10" onClick={() => setOpenMenuId(null)}/>
                              <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
                                <button type="button" onClick={() => {
                                handleTogglePin(s);
                                setOpenMenuId(null);
                            }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-700">
                                  <Pin className={`h-3.5 w-3.5 ${s.pinned ? "fill-current text-amber-500" : ""}`}/>
                                  {s.pinned ? t("unpinSetTitle") : t("pinSetTitle")}
                                </button>
                                <button type="button" onClick={() => {
                                handleStartEditSet(s);
                                setOpenMenuId(null);
                            }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-700">
                                  <Pencil className="h-3.5 w-3.5"/>
                                  {t("renameSetTitle")}
                                </button>
                                <div className="my-1 border-t border-zinc-100 dark:border-zinc-700"/>
                                <button type="button" onClick={() => {
                                setOpenMenuId(null);
                                if (confirm(t("confirmDeleteSet")))
                                    handleDeleteSet(s.id);
                            }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20">
                                  <Trash2 className="h-3.5 w-3.5"/>
                                  {t("deleteSetTitle")}
                                </button>
                              </div>
                            </>)}
                        </div>
                      </div>)}
                  </li>);
            })}
            </ul>
          </aside>

          
          <div className="min-w-0 w-full flex-1">
            {currentSet && (<>
                
                <div className="mb-4 w-full border-b border-zinc-200 pb-3 dark:border-zinc-800">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                        {currentSet.name}
                      </h2>
                      <p className="mt-0.5 text-sm text-zinc-400 dark:text-zinc-500">
                        {cards.length === 0
                    ? t("noCardsInSet")
                    : t("flashcardSetHeaderMeta").replace(
                        "{cards}",
                        String(cards.length),
                      )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {cards.length >= 2 && (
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
                      <button type="button" onClick={() => setShowKindleImport(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50" title="Import from Kindle">
                        📚 Kindle
                      </button>
                      {cards.length > 0 && (<button type="button" onClick={() => setShowAddModal(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
                          <Plus className="h-4 w-4"/>
                          {t("addNewFlashcard")}
                        </button>)}
                    </div>
                  </div>
                </div>

                {cards.length === 0 ? (<div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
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
    </div>);
}
