import type { FormDefinition, QuestionType, Scale } from "./form.js";
export interface User {
    id: string;
    name: string;
    email: string;
    profileImage: string | null;
    createdAt: string;
    updatedAt: string;
}
export type FormStatus = "draft" | "created" | "failed";
export interface SavedForm {
    id: string;
    title: string;
    description: string;
    googleFormId: string | null;
    googleFormUrl: string | null;
    status: FormStatus;
    questionCount: number;
    createdAt: string;
    updatedAt: string;
}
export interface SavedFormQuestion {
    id: string;
    formId: string;
    questionText: string;
    questionType: QuestionType;
    required: boolean;
    options: string[];
    orderIndex: number;
    section: string | null;
    scale: Scale | null;
}
export interface SavedFormDetail extends SavedForm {
    questions: SavedFormQuestion[];
}
export interface GenerationHistoryItem {
    id: string;
    prompt: string;
    generatedFormData: FormDefinition;
    createdAt: string;
}
export interface GenerateFormResponse {
    form: FormDefinition;
    generationId: string | null;
    provider: string;
    model: string;
}
export interface CreateGoogleFormResponse {
    form: SavedFormDetail;
    googleFormUrl: string;
}
export interface AuthConfig {
    googleEnabled: boolean;
    demoEnabled: boolean;
    integrationMode: "mock" | "live";
    demoAuthEnabled: boolean;
}
export interface ApiErrorBody {
    error: {
        code: string;
        message: string;
        details?: unknown;
        requestId?: string;
    };
}
//# sourceMappingURL=api.d.ts.map