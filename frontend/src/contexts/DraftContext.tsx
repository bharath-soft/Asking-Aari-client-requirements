import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { FormDefinition, FormStatus, SavedFormDetail } from "@gfa/shared";
import {
  createEmptyDraft,
  draftFromFormDefinition,
  draftFromSavedForm,
  draftStorageKey,
  removeStoredDraft,
  type EditorDraft,
} from "../lib/draft";
import { useAuth } from "./AuthContext";

function storageKey(userId: string | null): string | null {
  return userId ? draftStorageKey(userId) : null;
}

function loadStoredDraft(userId: string | null): EditorDraft | null {
  const key = storageKey(userId);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EditorDraft> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.title !== "string" ||
      typeof parsed.description !== "string" ||
      !Array.isArray(parsed.questions)
    ) {
      return null;
    }
    const questions = parsed.questions.filter(
      (question) =>
        question &&
        typeof question === "object" &&
        typeof question.clientId === "string" &&
        typeof question.text === "string" &&
        typeof question.type === "string",
    );
    if (questions.length === 0) return null;
    return {
      formId: typeof parsed.formId === "string" ? parsed.formId : null,
      generationId: typeof parsed.generationId === "string" ? parsed.generationId : null,
      title: parsed.title,
      description: parsed.description,
      googleFormUrl: typeof parsed.googleFormUrl === "string" ? parsed.googleFormUrl : null,
      status: parsed.status === "draft" || parsed.status === "created" || parsed.status === "failed" ? parsed.status : null,
      questions: questions.map((question) => ({
        clientId: question.clientId,
        text: question.text,
        type: question.type,
        required: Boolean(question.required),
        options: Array.isArray(question.options) ? question.options.filter((o): o is string => typeof o === "string") : [],
        section: typeof question.section === "string" ? question.section : "",
        scale:
          question.scale &&
          typeof question.scale === "object" &&
          typeof question.scale.min === "number" &&
          typeof question.scale.max === "number"
            ? {
                min: question.scale.min,
                max: question.scale.max,
                ...(typeof question.scale.lowLabel === "string" ? { lowLabel: question.scale.lowLabel } : {}),
                ...(typeof question.scale.highLabel === "string" ? { highLabel: question.scale.highLabel } : {}),
              }
            : { min: 1, max: 5 },
      })),
    };
  } catch {
    return null;
  }
}

function persistDraft(userId: string | null, draft: EditorDraft | null): void {
  const key = storageKey(userId);
  if (!key) return;
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Quota or privacy-mode failures should never break editing.
  }
}

export interface DraftContextValue {
  draft: EditorDraft | null;
  hydrated: boolean;
  setDraftFromGenerated: (form: FormDefinition, generationId: string | null) => void;
  openSavedForm: (form: SavedFormDetail) => void;
  ensureDraft: () => void;
  updateDraft: (updater: (draft: EditorDraft) => EditorDraft) => void;
  resetDraft: () => void;
  markSaved: (form: SavedFormDetail) => void;
  markPublished: (form: SavedFormDetail) => void;
  detachDeletedForm: (formId: string) => void;
}

const DraftContext = createContext<DraftContextValue | null>(null);

export function DraftProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [hydratedFor, setHydratedFor] = useState<string | null | undefined>(undefined);
  const previousUserRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const previous = previousUserRef.current;
    if (previous && userId && previous !== userId) {
      // Switching directly between two accounts: never carry the previous user's draft over.
      removeStoredDraft(previous);
    }
    // Signing out explicitly clears the stored draft in AuthContext. If a session simply expires,
    // the draft stays on this device (keyed by user id) so it can be restored after signing back in.
    previousUserRef.current = userId;
    setDraft(loadStoredDraft(userId));
    setHydratedFor(userId);
  }, [userId]);

  useEffect(() => {
    if (hydratedFor === userId && userId) {
      persistDraft(userId, draft);
    }
  }, [draft, hydratedFor, userId]);

  const hydrated = hydratedFor === userId;

  const setDraftFromGenerated = useCallback(
    (form: FormDefinition, generationId: string | null) => {
      setDraft(draftFromFormDefinition(form, { generationId }));
    },
    [],
  );

  const openSavedForm = useCallback((form: SavedFormDetail) => {
    setDraft(draftFromSavedForm(form));
  }, []);

  const ensureDraft = useCallback(() => {
    setDraft((current) => current ?? createEmptyDraft());
  }, []);

  const updateDraft = useCallback((updater: (current: EditorDraft) => EditorDraft) => {
    setDraft((current) => (current ? updater(current) : current));
  }, []);

  const resetDraft = useCallback(() => {
    setDraft(createEmptyDraft());
  }, []);

  const markSaved = useCallback((saved: SavedFormDetail) => {
    setDraft((current) => {
      if (!current) return current;
      const status: FormStatus = saved.status;
      return {
        ...current,
        formId: saved.id,
        status,
        googleFormUrl: saved.googleFormUrl ?? current.googleFormUrl,
      };
    });
  }, []);

  const markPublished = useCallback((saved: SavedFormDetail) => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        formId: saved.id,
        status: saved.status,
        googleFormUrl: saved.googleFormUrl ?? current.googleFormUrl,
      };
    });
  }, []);

  const detachDeletedForm = useCallback((formId: string) => {
    setDraft((current) => {
      if (!current || current.formId !== formId) return current;
      return { ...current, formId: null, status: null, googleFormUrl: null };
    });
  }, []);

  const value = useMemo<DraftContextValue>(
    () => ({
      draft,
      hydrated,
      setDraftFromGenerated,
      openSavedForm,
      ensureDraft,
      updateDraft,
      resetDraft,
      markSaved,
      markPublished,
      detachDeletedForm,
    }),
    [
      draft,
      hydrated,
      setDraftFromGenerated,
      openSavedForm,
      ensureDraft,
      updateDraft,
      resetDraft,
      markSaved,
      markPublished,
      detachDeletedForm,
    ],
  );

  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export function useDraft(): DraftContextValue {
  const context = useContext(DraftContext);
  if (!context) throw new Error("useDraft must be used within DraftProvider");
  return context;
}
