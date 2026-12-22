import type { GenerationOptions, TemplateId } from "./form.js";

export interface FormTemplate {
  id: TemplateId;
  name: string;
  description: string;
  icon: "graduation-cap" | "users" | "calendar-days" | "message-square-heart" | "list-checks" | "school" | "briefcase" | "book-open-check";
  defaultPrompt: string;
  options: Partial<GenerationOptions>;
}

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "student_feedback",
    name: "Student Feedback",
    description: "Collect course, teaching quality and campus feedback from students.",
    icon: "graduation-cap",
    defaultPrompt:
      "Create a student feedback form for college students with student name, department, year, 10 teaching-quality questions rated on a 5-point scale, and a paragraph suggestion question. Make important questions required.",
    options: {
      language: "English",
      questionCount: 15,
      audience: "College students",
      complexity: "standard",
      categories: ["Student Details", "Teaching Quality", "Suggestions"],
      requiredPercentage: 80,
      questionTypes: ["SHORT_ANSWER", "DROPDOWN", "MULTIPLE_CHOICE", "LINEAR_SCALE", "PARAGRAPH"],
      sections: 3,
    },
  },
  {
    id: "employee_feedback",
    name: "Employee Feedback",
    description: "Understand engagement, management, culture and workplace experience.",
    icon: "users",
    defaultPrompt:
      "Create an anonymous employee feedback survey covering team collaboration, manager support, growth opportunities and workplace satisfaction. Use mostly 5-point rating questions and two open-ended questions.",
    options: {
      language: "English",
      questionCount: 15,
      audience: "Employees",
      complexity: "standard",
      categories: ["Work Environment", "Management & Growth", "Open Feedback"],
      requiredPercentage: 80,
      questionTypes: ["MULTIPLE_CHOICE", "LINEAR_SCALE", "PARAGRAPH"],
      sections: 3,
    },
  },
  {
    id: "event_registration",
    name: "Event Registration",
    description: "Register attendees with contact details, session choices and expectations.",
    icon: "calendar-days",
    defaultPrompt:
      "Create an event registration form for a one-day technology workshop. Collect name, email, phone, organisation, role, session preference, dietary requirements and a question about what they hope to learn.",
    options: {
      language: "English",
      questionCount: 12,
      audience: "Event attendees",
      complexity: "standard",
      categories: ["Personal Details", "Event Preferences", "Additional Information"],
      requiredPercentage: 80,
      questionTypes: ["SHORT_ANSWER", "MULTIPLE_CHOICE", "CHECKBOX", "DROPDOWN", "DATE", "PARAGRAPH"],
      sections: 3,
    },
  },
  {
    id: "customer_feedback",
    name: "Customer Feedback",
    description: "Measure satisfaction with products, service and overall experience.",
    icon: "message-square-heart",
    defaultPrompt:
      "Create a customer feedback form for a retail store with contact details, product quality ratings, staff service rating, purchase channel and suggestions for improvement.",
    options: {
      language: "English",
      questionCount: 12,
      audience: "Customers",
      complexity: "standard",
      categories: ["Customer Details", "Product & Service", "Suggestions"],
      requiredPercentage: 75,
      questionTypes: ["SHORT_ANSWER", "MULTIPLE_CHOICE", "CHECKBOX", "LINEAR_SCALE", "DROPDOWN", "PARAGRAPH"],
      sections: 3,
    },
  },
  {
    id: "quiz",
    name: "Quiz",
    description: "Create a scored multiple-choice quiz with a few short answers and true/false style items.",
    icon: "list-checks",
    defaultPrompt:
      "Create a quiz on basic general knowledge and science for school students with 10 multiple-choice questions, 2 short-answer questions and 1 checkbox question. Make every question required.",
    options: {
      language: "English",
      questionCount: 12,
      audience: "School students",
      complexity: "standard",
      categories: ["General Knowledge", "Science"],
      requiredPercentage: 100,
      questionTypes: ["MULTIPLE_CHOICE", "CHECKBOX", "SHORT_ANSWER"],
      sections: 2,
    },
  },
  {
    id: "college_survey",
    name: "College Survey",
    description: "Gather comprehensive feedback on academics, faculty, facilities and student life.",
    icon: "school",
    defaultPrompt:
      "Create a college survey for undergraduate students covering admission process, faculty, library, labs, sports facilities, hostel, transport and overall satisfaction. Include rating and suggestion questions.",
    options: {
      language: "English",
      questionCount: 18,
      audience: "Undergraduate students",
      complexity: "standard",
      categories: ["Student Profile", "Academics", "Campus Facilities", "Suggestions"],
      requiredPercentage: 80,
      questionTypes: ["SHORT_ANSWER", "DROPDOWN", "MULTIPLE_CHOICE", "LINEAR_SCALE", "PARAGRAPH"],
      sections: 4,
    },
  },
  {
    id: "job_application",
    name: "Job Application",
    description: "Collect candidate details, experience, skills, availability and resume link.",
    icon: "briefcase",
    defaultPrompt:
      "Create a job application form for a junior software engineer role. Collect full name, email, phone, city, highest qualification, years of experience, skills, portfolio or LinkedIn URL, expected joining date, expected salary and Why do you want to join us?",
    options: {
      language: "English",
      questionCount: 14,
      audience: "Job applicants",
      complexity: "standard",
      categories: ["Personal Details", "Professional Background", "Availability & Motivation"],
      requiredPercentage: 85,
      questionTypes: ["SHORT_ANSWER", "DROPDOWN", "MULTIPLE_CHOICE", "CHECKBOX", "DATE", "PARAGRAPH"],
      sections: 3,
    },
  },
  {
    id: "course_evaluation",
    name: "Course Evaluation",
    description: "Evaluate course content, instructor effectiveness, workload and learning outcomes.",
    icon: "book-open-check",
    defaultPrompt:
      "Create a course evaluation form for university students covering course content, instructor clarity, assignments, workload, learning outcomes and suggestions. Use 5-point ratings for most questions and include two paragraph questions.",
    options: {
      language: "English",
      questionCount: 16,
      audience: "University students",
      complexity: "standard",
      categories: ["Course Details", "Instructor & Content", "Feedback"],
      requiredPercentage: 80,
      questionTypes: ["SHORT_ANSWER", "DROPDOWN", "MULTIPLE_CHOICE", "LINEAR_SCALE", "PARAGRAPH"],
      sections: 3,
    },
  },
];

export const FORM_TEMPLATE_MAP: Record<TemplateId, FormTemplate> = Object.fromEntries(
  FORM_TEMPLATES.map((template) => [template.id, template]),
) as Record<TemplateId, FormTemplate>;
