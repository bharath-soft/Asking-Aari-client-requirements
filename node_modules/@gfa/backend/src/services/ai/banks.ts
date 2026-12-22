import type { QuestionType, Scale, TemplateId } from "@gfa/shared";

export type BankLang = "en" | "ta";

export interface SeedQuestion {
  text: string;
  type: QuestionType;
  required: boolean;
  options: string[];
  scale?: Scale;
}

export interface BankSection {
  name: string;
  questions: SeedQuestion[];
}

export interface TemplateBank {
  title: string;
  description: string;
  sections: BankSection[];
  language: BankLang;
  languageName: string;
}

function q(
  text: string,
  type: QuestionType,
  extra: { required?: boolean; options?: string[]; scale?: Scale } = {},
): SeedQuestion {
  const seed: SeedQuestion = {
    text,
    type,
    required: extra.required ?? false,
    options: type === "MULTIPLE_CHOICE" || type === "CHECKBOX" || type === "DROPDOWN" ? (extra.options ?? []) : [],
  };
  if (type === "LINEAR_SCALE") seed.scale = extra.scale ?? { min: 1, max: 5 };
  return seed;
}

function rating(text: string, required = true, scale?: Partial<Scale>): SeedQuestion {
  return q(text, "LINEAR_SCALE", {
    required,
    scale: { min: 1, max: 5, ...scale },
  });
}

function suggestion(text: string, required = false): SeedQuestion {
  return q(text, "PARAGRAPH", { required });
}

function buildStudentFeedbackEnglish(): TemplateBank {
  const ratingLabels = { lowLabel: "Poor", highLabel: "Excellent" };
  const teaching = [
    "The teacher explains concepts clearly.",
    "The teacher is well prepared for each class.",
    "The teacher encourages questions and discussion.",
    "The teacher uses examples to make lessons easy to understand.",
    "The teacher covers the syllabus on time.",
    "The teacher provides helpful feedback on assignments.",
    "The teacher is approachable and supportive.",
    "The teacher uses practical activities or demonstrations effectively.",
    "The teacher treats all students fairly and respectfully.",
    "The classes are engaging and hold my attention.",
  ].map((text) => rating(text, true, ratingLabels));

  return {
    title: "Student Feedback Form",
    description:
      "Help us improve the teaching and learning experience by sharing your honest feedback. Your responses are valuable to us.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Student Details",
        questions: [
          q("Student Name", "SHORT_ANSWER", { required: true }),
          q("Department", "DROPDOWN", {
            required: true,
            options: ["Computer Science", "Electronics", "Mechanical", "Civil", "Commerce", "Arts", "Other"],
          }),
          q("Year of Study", "DROPDOWN", {
            required: true,
            options: ["First Year", "Second Year", "Third Year", "Final Year"],
          }),
          q("Email Address", "SHORT_ANSWER"),
          q("College Name", "SHORT_ANSWER"),
        ],
      },
      {
        name: "Teaching & Learning",
        questions: [
          ...teaching,
          q("Which teaching method helped you learn best?", "MULTIPLE_CHOICE", {
            required: true,
            options: ["Lectures", "Practical sessions", "Group discussions", "Online resources"],
          }),
          rating("How useful were the course materials and notes?", true, ratingLabels),
          rating("How would you rate the library and digital resources?", true, ratingLabels),
          rating("How would you rate the classroom and laboratory facilities?", true, ratingLabels),
          rating("Overall, how would you rate your learning experience?", true, ratingLabels),
        ],
      },
      {
        name: "Suggestions",
        questions: [
          suggestion("What did you like most about the teaching and learning experience?"),
          suggestion("What suggestions do you have to improve the course or classes?"),
          suggestion("Is there anything else you would like to share?"),
        ],
      },
    ],
  };
}

function buildStudentFeedbackTamil(): TemplateBank {
  const labels = { lowLabel: "மிகக் குறைவு", highLabel: "மிகச் சிறப்பு" };
  const teaching = [
    "ஆசிரியர்கள் பாடக் கருத்துகளைத் தெளிவாக விளக்குகிறார்கள்.",
    "ஆசிரியர்கள் ஒவ்வொரு வகுப்பிற்கும் நன்கு தயாராக வருகிறார்கள்.",
    "ஆசிரியர்கள் கேள்விகள் கேட்கவும் விவாதிக்கவும் ஊக்குவிக்கிறார்கள்.",
    "பாடத்தை எளிதில் புரிந்துகொள்ள எடுத்துக்காட்டுகளைப் பயன்படுத்துகிறார்கள்.",
    "பாடத்திட்டம் நேரத்தில் முழுமையாகக் கற்பிக்கப்படுகிறது.",
    "வீட்டுப்பாடங்கள் மற்றும் தேர்வுகளுக்கு உதவிகரமான கருத்துகள் வழங்குகிறார்கள்.",
    "ஆசிரியர்கள் அணுகக்கூடியவர்களாகவும் ஆதரவாகவும் இருக்கிறார்கள்.",
    "நடைமுறைப் பயிற்சிகள் மற்றும் செயல்விளக்கங்கள் பயனுள்ளதாக உள்ளன.",
    "அனைத்து மாணவர்களையும் நியாயமாகவும் மரியாதையாகவும் நடத்துகிறார்கள்.",
    "வகுப்புகள் கவனத்தை ஈர்க்கும் வகையில் சுவாரசியமாக நடக்கின்றன.",
  ].map((text) => rating(text, true, labels));

  return {
    title: "மாணவர் கருத்துக் கேட்பு படிவம்",
    description:
      "கற்பித்தல் மற்றும் கற்றல் அனுபவத்தை மேம்படுத்த உங்கள் நேர்மையான கருத்துகளைப் பகிருங்கள். உங்கள் பதில்கள் எங்களுக்கு மிகவும் மதிப்புமிக்கவை.",
    language: "ta",
    languageName: "Tamil",
    sections: [
      {
        name: "மாணவர் விவரங்கள்",
        questions: [
          q("மாணவர் பெயர்", "SHORT_ANSWER", { required: true }),
          q("துறை", "DROPDOWN", {
            required: true,
            options: ["கணினி அறிவியல்", "மின்னணுவியல்", "இயந்திரவியல்", "குடிமைப் பொறியியல்", "வணிகவியல்", "கலை", "மற்றவை"],
          }),
          q("படிக்கும் ஆண்டு", "DROPDOWN", {
            required: true,
            options: ["முதல் ஆண்டு", "இரண்டாம் ஆண்டு", "மூன்றாம் ஆண்டு", "இறுதி ஆண்டு"],
          }),
          q("மின்னஞ்சல் முகவரி", "SHORT_ANSWER"),
          q("கல்லூரி பெயர்", "SHORT_ANSWER"),
        ],
      },
      {
        name: "கற்பித்தல் மற்றும் கற்றல்",
        questions: [
          ...teaching,
          q("எந்த வகை கற்பித்தல் முறை உங்களுக்கு மிகவும் பயனுள்ளதாக இருந்தது?", "MULTIPLE_CHOICE", {
            required: true,
            options: ["விரிவுரைகள்", "நடைமுறைப் பயிற்சிகள்", "குழு விவாதங்கள்", "இணைய வளங்கள்"],
          }),
          rating("பாடப் பொருட்கள் மற்றும் பாடக்குறிப்புகள் எவ்வளவு பயனுள்ளதாக இருந்தன?", true, labels),
          rating("நூலகம் மற்றும் மின்னணு வளங்களின் வசதி எவ்வாறு உள்ளது?", true, labels),
          rating("ஆய்வகம் மற்றும் வகுப்பறை வசதிகள் எவ்வாறு உள்ளன?", true, labels),
          rating("ஒட்டுமொத்த கற்றல் அனுபவம் எவ்வாறு இருந்தது?", true, labels),
        ],
      },
      {
        name: "கருத்துகள் மற்றும் பரிந்துரைகள்",
        questions: [
          suggestion("கற்பித்தல் மற்றும் கற்றல் அனுபவத்தில் உங்களுக்கு மிகவும் பிடித்த விஷயம் என்ன?"),
          suggestion("பாடம் அல்லது வகுப்புகளை மேம்படுத்துவதற்கு உங்கள் பரிந்துரைகள் என்ன?"),
          suggestion("நீங்கள் பகிர விரும்பும் வேறு ஏதேனும் கருத்துகள் உள்ளனவா?"),
        ],
      },
    ],
  };
}

function buildEmployeeFeedbackEnglish(): TemplateBank {
  const labels = { lowLabel: "Strongly disagree", highLabel: "Strongly agree" };
  return {
    title: "Employee Feedback Survey",
    description:
      "Your feedback helps us build a better workplace. Responses are anonymous unless you choose to share your details.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "About Your Role",
        questions: [
          q("Which department do you work in?", "DROPDOWN", {
            required: true,
            options: ["Engineering", "Product", "Sales", "Marketing", "Operations", "Human Resources", "Finance", "Other"],
          }),
          q("How long have you worked with the organisation?", "DROPDOWN", {
            required: true,
            options: ["Less than 1 year", "1–3 years", "3–5 years", "More than 5 years"],
          }),
          q("What is your current role level?", "MULTIPLE_CHOICE", {
            options: ["Team member", "Team lead", "Manager", "Senior leadership"],
          }),
          q("Where do you primarily work from?", "DROPDOWN", { options: ["Office", "Remote", "Hybrid"] }),
        ],
      },
      {
        name: "Workplace Experience",
        questions: [
          ...[
            "I have the tools and resources I need to do my job well.",
            "My workload is manageable and reasonable.",
            "My team communicates openly and effectively.",
            "I feel respected by my colleagues.",
            "My manager supports my growth and development.",
            "I receive clear and useful feedback on my work.",
            "I understand how my work contributes to company goals.",
            "I have opportunities to learn new skills.",
            "I feel comfortable sharing new ideas.",
            "Overall, I am satisfied with my work environment.",
          ].map((text) => rating(text, true, labels)),
          q("Which part of your work is most rewarding?", "MULTIPLE_CHOICE", {
            options: ["Solving challenging problems", "Working with my team", "Helping customers", "Learning new skills", "Recognition and rewards"],
          }),
          q("Which area needs the most improvement?", "MULTIPLE_CHOICE", {
            required: true,
            options: ["Communication", "Workload", "Management support", "Career growth", "Compensation & benefits", "Tools & technology"],
          }),
        ],
      },
      {
        name: "Open Feedback",
        questions: [
          suggestion("What do you enjoy most about working here?"),
          suggestion("What changes would make your work experience better?"),
          suggestion("Is there anything else you would like to share?"),
        ],
      },
    ],
  };
}

function buildEventRegistrationEnglish(): TemplateBank {
  return {
    title: "Event Registration Form",
    description: "Register for our upcoming event. Please complete all required fields so we can confirm your place.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Personal Details",
        questions: [
          q("Full Name", "SHORT_ANSWER", { required: true }),
          q("Email Address", "SHORT_ANSWER", { required: true }),
          q("Phone Number", "SHORT_ANSWER", { required: true }),
          q("Organisation / College", "SHORT_ANSWER"),
          q("Role / Designation", "DROPDOWN", { options: ["Student", "Faculty", "Professional", "Entrepreneur", "Other"] }),
        ],
      },
      {
        name: "Event Preferences",
        questions: [
          q("Which session would you like to attend?", "MULTIPLE_CHOICE", {
            required: true,
            options: ["Morning workshop", "Afternoon workshop", "Full-day pass"],
          }),
          q("Which topics interest you?", "CHECKBOX", {
            options: ["AI & Automation", "Web Development", "Data Analytics", "Design", "Entrepreneurship"],
          }),
          q("Preferred mode of attendance", "MULTIPLE_CHOICE", { required: true, options: ["In person", "Online"] }),
          q("Preferred arrival date", "DATE"),
          q("Do you have any dietary requirements?", "SHORT_ANSWER"),
          q("How did you hear about this event?", "DROPDOWN", {
            options: ["Social media", "Email", "Friend / colleague", "College", "Other"],
          }),
        ],
      },
      {
        name: "Additional Information",
        questions: [
          suggestion("What do you hope to learn from this event?"),
          q("Do you require any accessibility support?", "SHORT_ANSWER"),
          suggestion("Any questions for the organisers?"),
        ],
      },
    ],
  };
}

function buildCustomerFeedbackEnglish(): TemplateBank {
  const labels = { lowLabel: "Very poor", highLabel: "Excellent" };
  return {
    title: "Customer Feedback Form",
    description: "Thank you for choosing us. Your feedback helps us improve our products and service.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Customer Details",
        questions: [
          q("Name", "SHORT_ANSWER"),
          q("Email Address", "SHORT_ANSWER"),
          q("Phone Number", "SHORT_ANSWER"),
          q("How did you hear about us?", "DROPDOWN", {
            options: ["Social media", "Friend / family", "Online search", "Advertisement", "Walk-in", "Other"],
          }),
        ],
      },
      {
        name: "Product & Service",
        questions: [
          q("How often do you shop with us?", "MULTIPLE_CHOICE", {
            options: ["First time", "Occasionally", "Monthly", "Weekly"],
          }),
          q("Which products did you purchase?", "CHECKBOX", {
            options: ["Clothing", "Accessories", "Home & lifestyle", "Beauty", "Other"],
          }),
          ...[
            "The product quality met my expectations.",
            "The products are reasonably priced.",
            "The staff were friendly and helpful.",
            "The store was clean and well organised.",
            "Checkout and billing were quick and easy.",
            "Overall, I am satisfied with my experience.",
          ].map((text) => rating(text, true, labels)),
          rating("How likely are you to recommend us to a friend?", true, {
            min: 1,
            max: 10,
            lowLabel: "Not likely",
            highLabel: "Very likely",
          }),
          q("Which purchase channel did you use?", "MULTIPLE_CHOICE", {
            options: ["In-store", "Website", "Mobile app", "Phone order"],
          }),
        ],
      },
      {
        name: "Suggestions",
        questions: [
          suggestion("What did you like most about your experience?"),
          suggestion("What could we improve?"),
          suggestion("Any other comments?"),
        ],
      },
    ],
  };
}

function buildQuizEnglish(): TemplateBank {
  return {
    title: "General Knowledge & Science Quiz",
    description: "Answer all questions to the best of your knowledge. Each question is required.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Participant Details",
        questions: [
          q("Full Name", "SHORT_ANSWER", { required: true }),
          q("Class / Grade", "DROPDOWN", { required: true, options: ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10"] }),
          q("School Name", "SHORT_ANSWER"),
        ],
      },
      {
        name: "Quiz Questions",
        questions: [
          q("Which planet is known as the Red Planet?", "MULTIPLE_CHOICE", { required: true, options: ["Venus", "Mars", "Jupiter", "Mercury"] }),
          q("What is the boiling point of water at sea level?", "MULTIPLE_CHOICE", { required: true, options: ["90°C", "95°C", "100°C", "110°C"] }),
          q("Which gas do plants absorb from the air for photosynthesis?", "MULTIPLE_CHOICE", { required: true, options: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"] }),
          q("What is the largest mammal in the world?", "MULTIPLE_CHOICE", { required: true, options: ["African elephant", "Blue whale", "Giraffe", "Polar bear"] }),
          q("Which is the longest river in the world?", "MULTIPLE_CHOICE", { required: true, options: ["Amazon", "Nile", "Yangtze", "Mississippi"] }),
          q("What is the chemical symbol for gold?", "MULTIPLE_CHOICE", { required: true, options: ["Go", "Gd", "Au", "Ag"] }),
          q("How many continents are there on Earth?", "MULTIPLE_CHOICE", { required: true, options: ["5", "6", "7", "8"] }),
          q("Which organ pumps blood through the human body?", "MULTIPLE_CHOICE", { required: true, options: ["Brain", "Lungs", "Heart", "Liver"] }),
          q("What force keeps planets in orbit around the Sun?", "MULTIPLE_CHOICE", { required: true, options: ["Magnetism", "Gravity", "Friction", "Electricity"] }),
          q("Which is the largest ocean on Earth?", "MULTIPLE_CHOICE", { required: true, options: ["Atlantic Ocean", "Indian Ocean", "Arctic Ocean", "Pacific Ocean"] }),
          q("Which of the following are renewable energy sources?", "CHECKBOX", { required: true, options: ["Solar energy", "Wind energy", "Coal", "Hydroelectric power"] }),
          q("Which of these are prime numbers?", "CHECKBOX", { required: true, options: ["2", "4", "7", "9"] }),
          q("What is the capital of India?", "SHORT_ANSWER", { required: true }),
          q("Name one way to reduce plastic waste.", "SHORT_ANSWER", { required: true }),
        ],
      },
      {
        name: "Reflection",
        questions: [
          suggestion("Which question did you find the most interesting?"),
          suggestion("What topic would you like to learn more about?"),
          suggestion("Any feedback for the quiz?"),
        ],
      },
    ],
  };
}

function buildCollegeSurveyEnglish(): TemplateBank {
  const labels = { lowLabel: "Very poor", highLabel: "Excellent" };
  return {
    title: "College Experience Survey",
    description: "Share your experience as a student to help us improve academics, facilities and campus life.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Student Profile",
        questions: [
          q("Full Name", "SHORT_ANSWER"),
          q("Programme / Degree", "DROPDOWN", {
            required: true,
            options: ["B.A.", "B.Sc.", "B.Com.", "B.E. / B.Tech", "B.B.A.", "B.C.A.", "Other"],
          }),
          q("Year of Study", "DROPDOWN", {
            required: true,
            options: ["First Year", "Second Year", "Third Year", "Final Year"],
          }),
          q("Mode of Admission", "MULTIPLE_CHOICE", {
            options: ["Merit", "Management quota", "Scholarship", "Other"],
          }),
        ],
      },
      {
        name: "Academics & Campus",
        questions: [
          ...[
            "The admission process was clear and smooth.",
            "The curriculum is relevant and well structured.",
            "Faculty members are knowledgeable and approachable.",
            "Classes start and finish on time.",
            "Library resources are adequate and accessible.",
            "Laboratory and practical facilities are well maintained.",
            "Sports and extracurricular activities are well supported.",
            "Hostel facilities are safe and comfortable (if applicable).",
            "Transport facilities are reliable and affordable (if applicable).",
            "Overall, I am satisfied with my college experience.",
          ].map((text) => rating(text, true, labels)),
          q("Which campus facility needs the most improvement?", "MULTIPLE_CHOICE", {
            required: true,
            options: ["Library", "Laboratories", "Classrooms", "Sports facilities", "Hostel", "Transport", "Canteen"],
          }),
          q("How often do you use the college library?", "MULTIPLE_CHOICE", {
            options: ["Daily", "Weekly", "Monthly", "Rarely", "Never"],
          }),
        ],
      },
      {
        name: "Suggestions",
        questions: [
          suggestion("What do you like most about the college?"),
          suggestion("What improvements would you suggest?"),
          suggestion("Any other feedback?"),
        ],
      },
    ],
  };
}

function buildJobApplicationEnglish(): TemplateBank {
  return {
    title: "Job Application Form — Junior Software Engineer",
    description: "Thank you for your interest in joining our team. Please complete this application accurately.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Personal Details",
        questions: [
          q("Full Name", "SHORT_ANSWER", { required: true }),
          q("Email Address", "SHORT_ANSWER", { required: true }),
          q("Phone Number", "SHORT_ANSWER", { required: true }),
          q("Current City", "SHORT_ANSWER", { required: true }),
          q("LinkedIn / Portfolio URL", "SHORT_ANSWER"),
        ],
      },
      {
        name: "Professional Background",
        questions: [
          q("Highest Qualification", "DROPDOWN", {
            required: true,
            options: ["Diploma", "B.E. / B.Tech", "B.Sc. Computer Science", "B.C.A.", "M.C.A.", "M.Tech", "Other"],
          }),
          q("Years of Experience", "DROPDOWN", {
            required: true,
            options: ["Fresher", "0–1 year", "1–3 years", "3–5 years", "5+ years"],
          }),
          q("Which programming languages do you know?", "CHECKBOX", {
            required: true,
            options: ["JavaScript / TypeScript", "Python", "Java", "C / C++", "SQL", "Other"],
          }),
          q("Which areas have you worked on?", "CHECKBOX", {
            options: ["Frontend development", "Backend development", "Databases", "Testing", "Cloud / DevOps", "Mobile development"],
          }),
          suggestion("Describe a project you are proud of."),
        ],
      },
      {
        name: "Availability & Motivation",
        questions: [
          q("Expected Joining Date", "DATE", { required: true }),
          q("Expected Annual Salary (INR)", "SHORT_ANSWER"),
          q("Are you willing to relocate?", "MULTIPLE_CHOICE", { required: true, options: ["Yes", "No", "Maybe"] }),
          q("Why do you want to join our team?", "PARAGRAPH", { required: true }),
          q("Any questions for us?", "PARAGRAPH"),
        ],
      },
    ],
  };
}

function buildCourseEvaluationEnglish(): TemplateBank {
  const labels = { lowLabel: "Strongly disagree", highLabel: "Strongly agree" };
  return {
    title: "Course Evaluation Form",
    description: "Help us improve this course by sharing your feedback on the content, instructor and learning experience.",
    language: "en",
    languageName: "English",
    sections: [
      {
        name: "Course Details",
        questions: [
          q("Student Name", "SHORT_ANSWER"),
          q("Course Name / Code", "SHORT_ANSWER", { required: true }),
          q("Semester", "DROPDOWN", {
            required: true,
            options: ["Semester 1", "Semester 2", "Semester 3", "Semester 4", "Semester 5", "Semester 6", "Semester 7", "Semester 8"],
          }),
          q("Programme", "DROPDOWN", { options: ["B.A.", "B.Sc.", "B.Com.", "B.E. / B.Tech", "B.B.A.", "B.C.A.", "Other"] }),
        ],
      },
      {
        name: "Instructor & Content",
        questions: [
          ...[
            "The course objectives were clear from the beginning.",
            "The course content was well organised.",
            "The instructor explained concepts clearly.",
            "The instructor encouraged participation and questions.",
            "The learning materials supported the course well.",
            "Assignments were relevant to the course objectives.",
            "The workload was appropriate for the credits.",
            "The instructor provided helpful and timely feedback.",
            "Assessment criteria were fair and transparent.",
            "The course helped me achieve the learning outcomes.",
          ].map((text) => rating(text, true, labels)),
          q("Which part of the course was most valuable?", "MULTIPLE_CHOICE", {
            options: ["Lectures", "Assignments", "Practical sessions", "Group project", "Self-study materials"],
          }),
          q("Which area needs the most improvement?", "MULTIPLE_CHOICE", {
            required: true,
            options: ["Course content", "Teaching style", "Assessments", "Learning materials", "Workload", "Pacing"],
          }),
        ],
      },
      {
        name: "Feedback",
        questions: [
          suggestion("What did you enjoy most about this course?"),
          suggestion("What suggestions do you have to improve the course?"),
          suggestion("Any additional comments?"),
        ],
      },
    ],
  };
}

const ENGLISH_BUILDERS: Record<Exclude<TemplateId, "student_feedback">, () => TemplateBank> = {
  employee_feedback: buildEmployeeFeedbackEnglish,
  event_registration: buildEventRegistrationEnglish,
  customer_feedback: buildCustomerFeedbackEnglish,
  quiz: buildQuizEnglish,
  college_survey: buildCollegeSurveyEnglish,
  job_application: buildJobApplicationEnglish,
  course_evaluation: buildCourseEvaluationEnglish,
};

export function buildBank(template: TemplateId, language: BankLang): TemplateBank {
  if (template === "student_feedback") {
    return language === "ta" ? buildStudentFeedbackTamil() : buildStudentFeedbackEnglish();
  }
  return ENGLISH_BUILDERS[template]();
}

/** Extra generic questions appended to the middle pool when a request asks for more questions than the bank holds. */
export function buildExtraQuestions(language: BankLang, count: number): SeedQuestion[] {
  const en: SeedQuestion[] = [
    rating("Overall, how satisfied are you with this experience?", true, { lowLabel: "Very dissatisfied", highLabel: "Very satisfied" }),
    rating("How easy was it to complete this process?", true, { lowLabel: "Very difficult", highLabel: "Very easy" }),
    q("Which area do you think needs the most improvement?", "MULTIPLE_CHOICE", {
      required: true,
      options: ["Communication", "Quality", "Speed", "Support", "Other"],
    }),
    rating("How likely are you to recommend this to others?", true, { min: 1, max: 10, lowLabel: "Not likely", highLabel: "Very likely" }),
    q("How would you describe the overall quality?", "MULTIPLE_CHOICE", {
      required: true,
      options: ["Excellent", "Good", "Average", "Below average", "Poor"],
    }),
    suggestion("What is one thing we could do better?"),
    suggestion("Would you like to share any additional comments?"),
  ];
  const ta: SeedQuestion[] = [
    rating("ஒட்டுமொத்த அனுபவத்தில் நீங்கள் எவ்வளவு திருப்தியடைந்துள்ளீர்கள்?", true, { lowLabel: "மிகவும் அதிருப்தி", highLabel: "மிகவும் திருப்தி" }),
    rating("இந்தச் செயல்முறையை முடிப்பது எவ்வளவு எளிதாக இருந்தது?", true, { lowLabel: "மிகவும் கடினம்", highLabel: "மிகவும் எளிது" }),
    q("எந்தப் பகுதி மிகவும் மேம்படுத்தப்பட வேண்டும்?", "MULTIPLE_CHOICE", {
      required: true,
      options: ["தொடர்பு", "தரம்", "வேகம்", "ஆதரவு", "மற்றவை"],
    }),
    rating("இதை மற்றவர்களுக்குப் பரிந்துரைக்கும் வாய்ப்பு எவ்வளவு?", true, { min: 1, max: 10, lowLabel: "பரிந்துரைக்க மாட்டேன்", highLabel: "மிகவும் விரும்புவேன்" }),
    q("ஒட்டுமொத்தத் தரத்தை எவ்வாறு விவரிப்பீர்கள்?", "MULTIPLE_CHOICE", {
      required: true,
      options: ["மிகச் சிறப்பு", "நல்லது", "சராசரி", "சராசரிக்கும் கீழ்", "மோசமானது"],
    }),
    suggestion("நாங்கள் மேம்படுத்த வேண்டிய ஒரு விஷயம் என்ன?"),
    suggestion("நீங்கள் பகிர விரும்பும் கூடுதல் கருத்துகள் ஏதேனும் உள்ளனவா?"),
  ];
  const pool = language === "ta" ? ta : en;
  const result: SeedQuestion[] = [];
  for (let index = 0; index < count; index += 1) {
    const item = pool[index % pool.length];
    if (!item) continue;
    result.push({
      ...item,
      options: [...item.options],
      scale: item.scale ? { ...item.scale } : undefined,
      text: index < pool.length ? item.text : `${item.text} (${Math.floor(index / pool.length) + 1})`,
    });
  }
  return result;
}
