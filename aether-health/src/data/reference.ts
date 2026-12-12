// Static reference data for a fictional 400-bed hospital. All people are invented.
import type { Department, DepartmentId, Doctor } from '@/types';

export const HOSPITAL = {
  name: 'Aether Health',
  branches: ['Bengaluru Central', 'Whitefield', 'Mysuru'] as const,
};

export const DEPARTMENTS: Department[] = [
  { id: 'general', name: 'General Ward', short: 'GEN', building: 'North Block', floor: 2, totalBeds: 120, head: 'Dr. Rohan Mehta', avgWaitMin: 24, hue: '8 111 104' },
  { id: 'icu', name: 'ICU', short: 'ICU', building: 'Central Block', floor: 4, totalBeds: 40, head: 'Dr. Kavya Iyer', avgWaitMin: 6, hue: '220 53 69' },
  { id: 'emergency', name: 'Emergency', short: 'ER', building: 'Central Block', floor: 0, totalBeds: 40, head: 'Dr. Arjun Nair', avgWaitMin: 14, hue: '183 121 31' },
  { id: 'pediatrics', name: 'Pediatrics', short: 'PED', building: 'South Block', floor: 1, totalBeds: 60, head: 'Dr. Meera Pillai', avgWaitMin: 19, hue: '57 120 214' },
  { id: 'cardiology', name: 'Cardiology', short: 'CAR', building: 'Central Block', floor: 3, totalBeds: 80, head: 'Dr. Vikram Rao', avgWaitMin: 31, hue: '13 148 136' },
  { id: 'neurology', name: 'Neurology', short: 'NEU', building: 'South Block', floor: 2, totalBeds: 60, head: 'Dr. Sana Qureshi', avgWaitMin: 27, hue: '113 128 150' },
];

export const DEPT: Record<DepartmentId, Department> = Object.fromEntries(DEPARTMENTS.map((d) => [d.id, d])) as Record<DepartmentId, Department>;

/** Occupied beds per department at seed time: sums to 312 of 400 (78%). */
export const SEED_OCCUPIED: Record<DepartmentId, number> = { general: 98, icu: 36, emergency: 31, pediatrics: 41, cardiology: 63, neurology: 43 };
/** Critical patients per department at seed time: sums to 12. */
export const SEED_CRITICAL: Record<DepartmentId, number> = { general: 0, icu: 7, emergency: 2, pediatrics: 0, cardiology: 2, neurology: 1 };
export const SEED_OBSERVATION: Record<DepartmentId, number> = { general: 9, icu: 11, emergency: 6, pediatrics: 3, cardiology: 6, neurology: 3 };

const doc = (
  id: string,
  name: string,
  title: string,
  specialization: string,
  departmentId: DepartmentId,
  status: Doctor['status'],
  shift: string,
  room: string,
  yearsExperience: number,
): Doctor => ({
  id,
  name,
  initials: name.replace(/^Dr\.\s+/, '').split(' ').map((w) => w[0]).join('').slice(0, 2),
  title,
  specialization,
  departmentId,
  status,
  shift,
  room,
  yearsExperience,
  phone: `+91 80 4${id.slice(-2)}0 ${1200 + Number(id.slice(-2)) * 7}`,
});

export const DOCTORS: Doctor[] = [
  doc('d01', 'Dr. Ananya Sharma', 'Chief Medical Officer', 'Internal Medicine', 'general', 'available', '08:00–17:00', 'N-201', 21),
  doc('d02', 'Dr. Rohan Mehta', 'Head of Department', 'Internal Medicine', 'general', 'busy', '08:00–16:00', 'N-204', 17),
  doc('d03', 'Dr. Priya Raghavan', 'Consultant', 'Family Medicine', 'general', 'available', '09:00–18:00', 'N-207', 9),
  doc('d04', 'Dr. Farhan Siddiqui', 'Resident', 'Internal Medicine', 'general', 'busy', '07:00–19:00', 'N-210', 3),
  doc('d05', 'Dr. Kavya Iyer', 'Head of Department', 'Critical Care', 'icu', 'busy', '08:00–20:00', 'C-401', 15),
  doc('d06', 'Dr. Aditya Kulkarni', 'Consultant', 'Pulmonology & Critical Care', 'icu', 'busy', '20:00–08:00', 'C-404', 11),
  doc('d07', 'Dr. Neha Bhatt', 'Intensivist', 'Critical Care', 'icu', 'available', '08:00–20:00', 'C-406', 8),
  doc('d08', 'Dr. Arjun Nair', 'Head of Department', 'Emergency Medicine', 'emergency', 'busy', '08:00–20:00', 'C-012', 14),
  doc('d09', 'Dr. Ishita Banerjee', 'Consultant', 'Emergency Medicine', 'emergency', 'available', '14:00–02:00', 'C-014', 7),
  doc('d10', 'Dr. Karan Malhotra', 'Resident', 'Emergency Medicine', 'emergency', 'busy', '08:00–20:00', 'C-016', 2),
  doc('d11', 'Dr. Meera Pillai', 'Head of Department', 'Pediatrics', 'pediatrics', 'available', '09:00–17:00', 'S-101', 19),
  doc('d12', 'Dr. Siddharth Joshi', 'Consultant', 'Neonatology', 'pediatrics', 'busy', '08:00–16:00', 'S-104', 10),
  doc('d13', 'Dr. Tanvi Desai', 'Consultant', 'Pediatric Pulmonology', 'pediatrics', 'off', '—', 'S-106', 6),
  doc('d14', 'Dr. Vikram Rao', 'Head of Department', 'Interventional Cardiology', 'cardiology', 'busy', '08:00–17:00', 'C-301', 22),
  doc('d15', 'Dr. Lakshmi Menon', 'Consultant', 'Cardiac Electrophysiology', 'cardiology', 'available', '09:00–18:00', 'C-305', 12),
  doc('d16', 'Dr. Nikhil Agarwal', 'Consultant', 'Heart Failure', 'cardiology', 'busy', '08:00–16:00', 'C-308', 9),
  doc('d17', 'Dr. Ritu Saxena', 'Consultant', 'Non-invasive Cardiology', 'cardiology', 'off', '—', 'C-310', 8),
  doc('d18', 'Dr. Sana Qureshi', 'Head of Department', 'Stroke Neurology', 'neurology', 'available', '08:00–17:00', 'S-201', 16),
  doc('d19', 'Dr. Manish Gupta', 'Consultant', 'Epilepsy', 'neurology', 'busy', '09:00–18:00', 'S-204', 11),
  doc('d20', 'Dr. Deepa Krishnan', 'Consultant', 'Neuro-critical Care', 'neurology', 'available', '08:00–20:00', 'S-206', 13),
  doc('d21', 'Dr. Harish Reddy', 'Resident', 'Neurology', 'neurology', 'off', '—', 'S-208', 2),
  doc('d22', 'Dr. Pooja Venkatesh', 'Consultant', 'Geriatric Medicine', 'general', 'available', '10:00–19:00', 'N-212', 10),
];

export const DOCTOR: Record<string, Doctor> = Object.fromEntries(DOCTORS.map((d) => [d.id, d]));
export const doctorsIn = (dep: DepartmentId) => DOCTORS.filter((d) => d.departmentId === dep);

export const FIRST_F = ['Aarohi', 'Ananya', 'Bhavna', 'Charu', 'Deepika', 'Diya', 'Gauri', 'Harini', 'Ira', 'Jhanvi', 'Kavitha', 'Lata', 'Madhu', 'Meenakshi', 'Nandini', 'Nisha', 'Pallavi', 'Radha', 'Rekha', 'Sangeeta', 'Shalini', 'Shreya', 'Sunita', 'Swati', 'Tara', 'Uma', 'Vaishali', 'Yamini', 'Zoya', 'Fatima', 'Sarah', 'Anjali'];
export const FIRST_M = ['Aarav', 'Abhinav', 'Ajay', 'Amit', 'Anil', 'Arvind', 'Bharat', 'Chetan', 'Dev', 'Gaurav', 'Girish', 'Imran', 'Jatin', 'Kiran', 'Manoj', 'Mohan', 'Naveen', 'Om', 'Prakash', 'Rahul', 'Rajesh', 'Ramesh', 'Sanjay', 'Suresh', 'Tarun', 'Varun', 'Vinod', 'Yusuf', 'Joseph', 'Kabir', 'Mahesh', 'Ravi'];
export const SURNAMES = ['Acharya', 'Bose', 'Chandra', 'D’Souza', 'Fernandes', 'Ghosh', 'Hegde', 'Iyengar', 'Jain', 'Kamath', 'Khan', 'Kumar', 'Mishra', 'Murthy', 'Naidu', 'Pandey', 'Patel', 'Prabhu', 'Rao', 'Sastry', 'Sen', 'Shetty', 'Singh', 'Srinivasan', 'Thomas', 'Trivedi', 'Verma', 'Yadav', 'Gowda', 'Kapoor', 'Dutta', 'Shah'];

export const DIAGNOSES: Record<DepartmentId, string[]> = {
  general: ['Community-acquired pneumonia', 'Cellulitis, left leg', 'Type 2 diabetes, poorly controlled', 'Acute gastroenteritis', 'Urinary tract infection', 'Dengue fever', 'COPD exacerbation', 'Anaemia, iron deficiency'],
  icu: ['Septic shock', 'Acute respiratory distress syndrome', 'Diabetic ketoacidosis', 'Post-cardiac-arrest care', 'Multi-trauma, post-op', 'Severe pancreatitis', 'Respiratory failure, intubated'],
  emergency: ['Chest pain, under evaluation', 'Road traffic injury', 'Acute asthma', 'Syncope', 'Abdominal pain, query appendicitis', 'Fracture, distal radius', 'Hypoglycaemia'],
  pediatrics: ['Bronchiolitis', 'Febrile seizure', 'Acute gastroenteritis with dehydration', 'Pneumonia', 'Neonatal jaundice', 'Asthma exacerbation'],
  cardiology: ['NSTEMI', 'Acute decompensated heart failure', 'Atrial fibrillation, rapid ventricular rate', 'Post-PCI monitoring', 'Unstable angina', 'Complete heart block'],
  neurology: ['Acute ischaemic stroke', 'Status epilepticus, resolved', 'Guillain–Barré syndrome', 'Transient ischaemic attack', 'Migraine, refractory', 'Meningitis'],
};

export const CONDITIONS = ['Hypertension', 'Type 2 diabetes', 'Chronic kidney disease stage 3', 'Hypothyroidism', 'Asthma', 'Coronary artery disease', 'Obesity', 'Dyslipidaemia', 'COPD', 'Osteoarthritis'];
export const ALLERGIES = ['Penicillin', 'Sulfonamides', 'Iodinated contrast', 'Latex', 'Aspirin', 'Peanuts', 'Shellfish', 'Morphine'];
export const INSURERS = ['Star Health', 'HDFC ERGO', 'ICICI Lombard', 'Niva Bupa', 'PM-JAY', 'Self-pay', 'Care Health', 'CGHS'];
export const NURSES = ['Sr. Asha Thomas', 'Sr. Bindu Varghese', 'Nr. Chitra Gowda', 'Nr. Dinesh Kumar', 'Sr. Elizabeth Joseph', 'Nr. Firoz Ali', 'Nr. Geetha Rao', 'Sr. Hema Latha', 'Nr. Jaya Prakash', 'Nr. Kusum Devi', 'Sr. Mary George', 'Nr. Naveen Raj'];
