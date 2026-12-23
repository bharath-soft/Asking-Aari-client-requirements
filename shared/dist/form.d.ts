import { z } from "zod";
export declare const QUESTION_TYPES: readonly ["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"];
export type QuestionType = (typeof QUESTION_TYPES)[number];
export declare const CHOICE_QUESTION_TYPES: readonly ["MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN"];
export declare const QUESTION_TYPE_LABELS: Record<QuestionType, string>;
export declare function isChoiceType(type: QuestionType): boolean;
export declare const MAX_QUESTIONS = 100;
export declare const MAX_OPTIONS = 50;
export declare const MAX_SECTIONS = 20;
export declare const scaleSchema: z.ZodEffects<z.ZodObject<{
    min: z.ZodNumber;
    max: z.ZodNumber;
    lowLabel: z.ZodOptional<z.ZodString>;
    highLabel: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    min: number;
    max: number;
    lowLabel?: string | undefined;
    highLabel?: string | undefined;
}, {
    min: number;
    max: number;
    lowLabel?: string | undefined;
    highLabel?: string | undefined;
}>, {
    min: number;
    max: number;
    lowLabel?: string | undefined;
    highLabel?: string | undefined;
}, {
    min: number;
    max: number;
    lowLabel?: string | undefined;
    highLabel?: string | undefined;
}>;
export declare const questionSchema: z.ZodEffects<z.ZodObject<{
    text: z.ZodString;
    type: z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>;
    required: z.ZodBoolean;
    options: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    section: z.ZodOptional<z.ZodString>;
    scale: z.ZodOptional<z.ZodEffects<z.ZodObject<{
        min: z.ZodNumber;
        max: z.ZodNumber;
        lowLabel: z.ZodOptional<z.ZodString>;
        highLabel: z.ZodOptional<z.ZodString>;
    }, "strict", z.ZodTypeAny, {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    }, {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    }>, {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    }, {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    }>>;
}, "strict", z.ZodTypeAny, {
    options: string[];
    type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
    text: string;
    required: boolean;
    section?: string | undefined;
    scale?: {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    } | undefined;
}, {
    type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
    text: string;
    required: boolean;
    options?: string[] | undefined;
    section?: string | undefined;
    scale?: {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    } | undefined;
}>, {
    options: string[];
    type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
    text: string;
    required: boolean;
    section?: string | undefined;
    scale?: {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    } | undefined;
}, {
    type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
    text: string;
    required: boolean;
    options?: string[] | undefined;
    section?: string | undefined;
    scale?: {
        min: number;
        max: number;
        lowLabel?: string | undefined;
        highLabel?: string | undefined;
    } | undefined;
}>;
export declare const formDefinitionSchema: z.ZodEffects<z.ZodObject<{
    title: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    questions: z.ZodArray<z.ZodEffects<z.ZodObject<{
        text: z.ZodString;
        type: z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>;
        required: z.ZodBoolean;
        options: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        section: z.ZodOptional<z.ZodString>;
        scale: z.ZodOptional<z.ZodEffects<z.ZodObject<{
            min: z.ZodNumber;
            max: z.ZodNumber;
            lowLabel: z.ZodOptional<z.ZodString>;
            highLabel: z.ZodOptional<z.ZodString>;
        }, "strict", z.ZodTypeAny, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }>, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }>>;
    }, "strict", z.ZodTypeAny, {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }, {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }>, {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }, {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }>, "many">;
}, "strict", z.ZodTypeAny, {
    title: string;
    description: string;
    questions: {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[];
}, {
    title: string;
    questions: {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[];
    description?: string | undefined;
}>, {
    title: string;
    description: string;
    questions: {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[];
}, {
    title: string;
    questions: {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[];
    description?: string | undefined;
}>;
export type Scale = z.infer<typeof scaleSchema>;
export type FormQuestion = z.infer<typeof questionSchema>;
export type FormDefinition = z.infer<typeof formDefinitionSchema>;
export interface ValidationIssue {
    path: string;
    message: string;
}
export type ValidationResult = {
    success: true;
    data: FormDefinition;
} | {
    success: false;
    issues: ValidationIssue[];
};
export declare function formatZodIssues(error: z.ZodError): ValidationIssue[];
export declare function validateFormDefinition(input: unknown): ValidationResult;
/**
 * Returns a canonical definition: trimmed strings, empty options removed from non-choice
 * questions, and a default 1–5 scale for linear scale questions that omit one.
 */
export declare function normalizeFormDefinition(form: FormDefinition): FormDefinition;
export declare const TEMPLATE_IDS: readonly ["student_feedback", "employee_feedback", "event_registration", "customer_feedback", "quiz", "college_survey", "job_application", "course_evaluation"];
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export declare const COMPLEXITY_LEVELS: readonly ["simple", "standard", "detailed"];
export type Complexity = (typeof COMPLEXITY_LEVELS)[number];
export declare const generationOptionsSchema: z.ZodObject<{
    language: z.ZodOptional<z.ZodString>;
    questionCount: z.ZodOptional<z.ZodNumber>;
    audience: z.ZodOptional<z.ZodString>;
    complexity: z.ZodOptional<z.ZodEnum<["simple", "standard", "detailed"]>>;
    categories: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    requiredPercentage: z.ZodOptional<z.ZodNumber>;
    questionTypes: z.ZodOptional<z.ZodArray<z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>, "many">>;
    sections: z.ZodOptional<z.ZodNumber>;
    template: z.ZodOptional<z.ZodEnum<["student_feedback", "employee_feedback", "event_registration", "customer_feedback", "quiz", "college_survey", "job_application", "course_evaluation"]>>;
}, "strict", z.ZodTypeAny, {
    language?: string | undefined;
    questionCount?: number | undefined;
    audience?: string | undefined;
    complexity?: "simple" | "standard" | "detailed" | undefined;
    categories?: string[] | undefined;
    requiredPercentage?: number | undefined;
    questionTypes?: ("SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE")[] | undefined;
    sections?: number | undefined;
    template?: "student_feedback" | "employee_feedback" | "event_registration" | "customer_feedback" | "quiz" | "college_survey" | "job_application" | "course_evaluation" | undefined;
}, {
    language?: string | undefined;
    questionCount?: number | undefined;
    audience?: string | undefined;
    complexity?: "simple" | "standard" | "detailed" | undefined;
    categories?: string[] | undefined;
    requiredPercentage?: number | undefined;
    questionTypes?: ("SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE")[] | undefined;
    sections?: number | undefined;
    template?: "student_feedback" | "employee_feedback" | "event_registration" | "customer_feedback" | "quiz" | "college_survey" | "job_application" | "course_evaluation" | undefined;
}>;
export type GenerationOptions = z.infer<typeof generationOptionsSchema>;
export declare const generateFormRequestSchema: z.ZodObject<{
    prompt: z.ZodString;
    options: z.ZodOptional<z.ZodObject<{
        language: z.ZodOptional<z.ZodString>;
        questionCount: z.ZodOptional<z.ZodNumber>;
        audience: z.ZodOptional<z.ZodString>;
        complexity: z.ZodOptional<z.ZodEnum<["simple", "standard", "detailed"]>>;
        categories: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        requiredPercentage: z.ZodOptional<z.ZodNumber>;
        questionTypes: z.ZodOptional<z.ZodArray<z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>, "many">>;
        sections: z.ZodOptional<z.ZodNumber>;
        template: z.ZodOptional<z.ZodEnum<["student_feedback", "employee_feedback", "event_registration", "customer_feedback", "quiz", "college_survey", "job_application", "course_evaluation"]>>;
    }, "strict", z.ZodTypeAny, {
        language?: string | undefined;
        questionCount?: number | undefined;
        audience?: string | undefined;
        complexity?: "simple" | "standard" | "detailed" | undefined;
        categories?: string[] | undefined;
        requiredPercentage?: number | undefined;
        questionTypes?: ("SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE")[] | undefined;
        sections?: number | undefined;
        template?: "student_feedback" | "employee_feedback" | "event_registration" | "customer_feedback" | "quiz" | "college_survey" | "job_application" | "course_evaluation" | undefined;
    }, {
        language?: string | undefined;
        questionCount?: number | undefined;
        audience?: string | undefined;
        complexity?: "simple" | "standard" | "detailed" | undefined;
        categories?: string[] | undefined;
        requiredPercentage?: number | undefined;
        questionTypes?: ("SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE")[] | undefined;
        sections?: number | undefined;
        template?: "student_feedback" | "employee_feedback" | "event_registration" | "customer_feedback" | "quiz" | "college_survey" | "job_application" | "course_evaluation" | undefined;
    }>>;
}, "strict", z.ZodTypeAny, {
    prompt: string;
    options?: {
        language?: string | undefined;
        questionCount?: number | undefined;
        audience?: string | undefined;
        complexity?: "simple" | "standard" | "detailed" | undefined;
        categories?: string[] | undefined;
        requiredPercentage?: number | undefined;
        questionTypes?: ("SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE")[] | undefined;
        sections?: number | undefined;
        template?: "student_feedback" | "employee_feedback" | "event_registration" | "customer_feedback" | "quiz" | "college_survey" | "job_application" | "course_evaluation" | undefined;
    } | undefined;
}, {
    prompt: string;
    options?: {
        language?: string | undefined;
        questionCount?: number | undefined;
        audience?: string | undefined;
        complexity?: "simple" | "standard" | "detailed" | undefined;
        categories?: string[] | undefined;
        requiredPercentage?: number | undefined;
        questionTypes?: ("SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE")[] | undefined;
        sections?: number | undefined;
        template?: "student_feedback" | "employee_feedback" | "event_registration" | "customer_feedback" | "quiz" | "college_survey" | "job_application" | "course_evaluation" | undefined;
    } | undefined;
}>;
export type GenerateFormRequest = z.infer<typeof generateFormRequestSchema>;
export declare const createGoogleFormRequestSchema: z.ZodObject<{
    form: z.ZodEffects<z.ZodObject<{
        title: z.ZodString;
        description: z.ZodDefault<z.ZodString>;
        questions: z.ZodArray<z.ZodEffects<z.ZodObject<{
            text: z.ZodString;
            type: z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>;
            required: z.ZodBoolean;
            options: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
            section: z.ZodOptional<z.ZodString>;
            scale: z.ZodOptional<z.ZodEffects<z.ZodObject<{
                min: z.ZodNumber;
                max: z.ZodNumber;
                lowLabel: z.ZodOptional<z.ZodString>;
                highLabel: z.ZodOptional<z.ZodString>;
            }, "strict", z.ZodTypeAny, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }>, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }>>;
        }, "strict", z.ZodTypeAny, {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }, {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }>, {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }, {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }>, "many">;
    }, "strict", z.ZodTypeAny, {
        title: string;
        description: string;
        questions: {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
    }, {
        title: string;
        questions: {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
        description?: string | undefined;
    }>, {
        title: string;
        description: string;
        questions: {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
    }, {
        title: string;
        questions: {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
        description?: string | undefined;
    }>;
    generationId: z.ZodOptional<z.ZodString>;
    /** When present, the saved draft/published record is updated in place instead of creating a duplicate. */
    formId: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    form: {
        title: string;
        description: string;
        questions: {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
    };
    generationId?: string | undefined;
    formId?: string | undefined;
}, {
    form: {
        title: string;
        questions: {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
        description?: string | undefined;
    };
    generationId?: string | undefined;
    formId?: string | undefined;
}>;
export type CreateGoogleFormRequest = z.infer<typeof createGoogleFormRequestSchema>;
export declare const saveFormRequestSchema: z.ZodObject<{
    form: z.ZodEffects<z.ZodObject<{
        title: z.ZodString;
        description: z.ZodDefault<z.ZodString>;
        questions: z.ZodArray<z.ZodEffects<z.ZodObject<{
            text: z.ZodString;
            type: z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>;
            required: z.ZodBoolean;
            options: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
            section: z.ZodOptional<z.ZodString>;
            scale: z.ZodOptional<z.ZodEffects<z.ZodObject<{
                min: z.ZodNumber;
                max: z.ZodNumber;
                lowLabel: z.ZodOptional<z.ZodString>;
                highLabel: z.ZodOptional<z.ZodString>;
            }, "strict", z.ZodTypeAny, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }>, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }, {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            }>>;
        }, "strict", z.ZodTypeAny, {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }, {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }>, {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }, {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }>, "many">;
    }, "strict", z.ZodTypeAny, {
        title: string;
        description: string;
        questions: {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
    }, {
        title: string;
        questions: {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
        description?: string | undefined;
    }>, {
        title: string;
        description: string;
        questions: {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
    }, {
        title: string;
        questions: {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
        description?: string | undefined;
    }>;
}, "strict", z.ZodTypeAny, {
    form: {
        title: string;
        description: string;
        questions: {
            options: string[];
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
    };
}, {
    form: {
        title: string;
        questions: {
            type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
            text: string;
            required: boolean;
            options?: string[] | undefined;
            section?: string | undefined;
            scale?: {
                min: number;
                max: number;
                lowLabel?: string | undefined;
                highLabel?: string | undefined;
            } | undefined;
        }[];
        description?: string | undefined;
    };
}>;
export declare const updateFormRequestSchema: z.ZodEffects<z.ZodObject<{
    title: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
    questions: z.ZodOptional<z.ZodArray<z.ZodEffects<z.ZodObject<{
        text: z.ZodString;
        type: z.ZodEnum<["SHORT_ANSWER", "PARAGRAPH", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "LINEAR_SCALE", "DATE"]>;
        required: z.ZodBoolean;
        options: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        section: z.ZodOptional<z.ZodString>;
        scale: z.ZodOptional<z.ZodEffects<z.ZodObject<{
            min: z.ZodNumber;
            max: z.ZodNumber;
            lowLabel: z.ZodOptional<z.ZodString>;
            highLabel: z.ZodOptional<z.ZodString>;
        }, "strict", z.ZodTypeAny, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }>, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }, {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        }>>;
    }, "strict", z.ZodTypeAny, {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }, {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }>, {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }, {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }>, "many">>;
}, "strict", z.ZodTypeAny, {
    title?: string | undefined;
    description?: string | undefined;
    questions?: {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[] | undefined;
}, {
    title?: string | undefined;
    description?: string | undefined;
    questions?: {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[] | undefined;
}>, {
    title?: string | undefined;
    description?: string | undefined;
    questions?: {
        options: string[];
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[] | undefined;
}, {
    title?: string | undefined;
    description?: string | undefined;
    questions?: {
        type: "SHORT_ANSWER" | "PARAGRAPH" | "MULTIPLE_CHOICE" | "CHECKBOX" | "DROPDOWN" | "LINEAR_SCALE" | "DATE";
        text: string;
        required: boolean;
        options?: string[] | undefined;
        section?: string | undefined;
        scale?: {
            min: number;
            max: number;
            lowLabel?: string | undefined;
            highLabel?: string | undefined;
        } | undefined;
    }[] | undefined;
}>;
export declare const listFormsQuerySchema: z.ZodObject<{
    search: z.ZodOptional<z.ZodString>;
    sort: z.ZodOptional<z.ZodEnum<["newest", "oldest", "title_asc", "title_desc"]>>;
}, "strict", z.ZodTypeAny, {
    sort?: "newest" | "oldest" | "title_asc" | "title_desc" | undefined;
    search?: string | undefined;
}, {
    sort?: "newest" | "oldest" | "title_asc" | "title_desc" | undefined;
    search?: string | undefined;
}>;
export type ListFormsQuery = z.infer<typeof listFormsQuerySchema>;
export type FormSort = NonNullable<ListFormsQuery["sort"]>;
//# sourceMappingURL=form.d.ts.map