// Class names per country. Every class is stored as a shared code: G0 (pre-primary), G1-G12 (school year,
// counting from about age 6) and U (university), so each country sees its own names.
// A shared code does not mean the textbooks match: the syllabus must still agree.
// Checked lightly against public descriptions; countries not listed use "Grade 1-12".
export const LEVEL_CODES = ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12', 'U'];

const numbered = (word: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${word} ${from + i}`);

type System = { names: string[]; syllabus: string };

const GENERIC: System = { names: ['Pre-primary', ...numbered('Grade', 1, 12), 'University'], syllabus: 'National' };

const SYSTEMS: Record<string, System> = {
  Nigeria: { syllabus: 'WAEC', names: ['Nursery', ...numbered('Primary', 1, 6), 'JSS1', 'JSS2', 'JSS3', 'SS1', 'SS2', 'SS3', 'University'] },
  Ghana: { syllabus: 'WAEC', names: ['Kindergarten', ...numbered('Primary', 1, 6), 'JHS1', 'JHS2', 'JHS3', 'SHS1', 'SHS2', 'SHS3', 'University'] },
  Kenya: { syllabus: 'KICD', names: ['Pre-primary', ...numbered('Grade', 1, 10), 'Form 3 / Grade 11', 'Form 4 / Grade 12', 'University'] },
  'South Africa': { syllabus: 'CAPS', names: ['Grade R', ...numbered('Grade', 1, 12), 'University'] },
  // England starts a year earlier, so Year 2 lines up with Grade 1 by age.
  'United Kingdom': { syllabus: 'National Curriculum', names: [...numbered('Year', 1, 13), 'University'] },
  'United States': { syllabus: 'State standards', names: ['Kindergarten', ...numbered('Grade', 1, 12), 'College'] },
  India: { syllabus: 'CBSE', names: ['Kindergarten', ...numbered('Class', 1, 12), 'University'] },
};

const system = (country: string) => SYSTEMS[country] ?? GENERIC;

export const levelName = (country: string, code: string) => system(country).names[LEVEL_CODES.indexOf(code)] ?? code;

export const levelOptions = (country: string) => LEVEL_CODES.map(code => [code, levelName(country, code)] as const);

export const defaultSyllabus = (country: string) => system(country).syllabus;
