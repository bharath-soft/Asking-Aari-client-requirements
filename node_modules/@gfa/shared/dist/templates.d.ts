import type { GenerationOptions, TemplateId } from "./form.js";
export interface FormTemplate {
    id: TemplateId;
    name: string;
    description: string;
    icon: "graduation-cap" | "users" | "calendar-days" | "message-square-heart" | "list-checks" | "school" | "briefcase" | "book-open-check";
    defaultPrompt: string;
    options: Partial<GenerationOptions>;
}
export declare const FORM_TEMPLATES: FormTemplate[];
export declare const FORM_TEMPLATE_MAP: Record<TemplateId, FormTemplate>;
//# sourceMappingURL=templates.d.ts.map