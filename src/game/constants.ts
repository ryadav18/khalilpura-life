import type { CropType, LifeStage, WeatherType } from './types';

export const WORLD_HALF = 320; // 640m x 640m expanded open world!
export const PLAYER_HOME_POS = { x: -24, z: 24 };
export const POKHAR_CENTER = { x: 96, z: -38, rx: 36, rz: 26 };

export const LIFE_STAGE_META: Record<
  LifeStage,
  { label: string; hindi: string; ageRange: string; speedMult: number; heightScale: number; desc: string }
> = {
  bachpan: {
    label: 'Bachpan (Childhood)',
    hindi: 'बचपन',
    ageRange: '6–15 yrs',
    speedMult: 1.05,
    heightScale: 0.72,
    desc: 'Go to Prathamik Vidyalaya, play Gully Cricket, eat Maa ka Litti-Chokha, explore every gali!',
  },
  jawani: {
    label: 'Jawani (Youth)',
    hindi: 'जवानी',
    ageRange: '16–28 yrs',
    speedMult: 1.18,
    heightScale: 1.0,
    desc: 'Farm khet, ride Hero Cycle, earn ₹ at Dukan, make friends & celebrate Shaadi!',
  },
  grihastha: {
    label: 'Grihastha (Adulthood)',
    hindi: 'गृहस्थ',
    ageRange: '29–55 yrs',
    speedMult: 1.0,
    heightScale: 1.03,
    desc: 'Expand farming & Dukan business, raise kids, keep a Gaay, upgrade Apna Ghar to 2-story terrace!',
  },
  budhapa: {
    label: 'Budhapa (Elder)',
    hindi: 'बुढ़ापा',
    ageRange: '56–80 yrs',
    speedMult: 0.74,
    heightScale: 0.94,
    desc: 'Sit on Peepal Chabutra, bless village youth, visit Devi Mandir/Masjid & leave a lasting legacy.',
  },
};

export function getLifeStage(ageYears: number): LifeStage {
  if (ageYears < 16) return 'bachpan';
  if (ageYears < 29) return 'jawani';
  if (ageYears < 56) return 'grihastha';
  return 'budhapa';
}

export const WEATHER_META: Record<WeatherType, { label: string; hindi: string; short: string }> = {
  dhoop: { label: 'Dhoop (Sunny)', hindi: 'धूप', short: 'Sunny' },
  badal: { label: 'Badal (Cloudy)', hindi: 'बादल', short: 'Cloudy' },
  barish: { label: 'Barish (Monsoon)', hindi: 'बारिश', short: 'Rain' },
  kohra: { label: 'Kohra (Winter Fog)', hindi: 'कोहरा', short: 'Fog' },
  aandhi: { label: 'Aandhi (Dust Breeze)', hindi: 'आंधी', short: 'Breeze' },
};

export const CROP_META: Record<
  CropType,
  { label: string; seedCost: number; sellPrice: number; growDays: number; color: string; stalkColor: string }
> = {
  dhaan: {
    label: 'Dhaan (Paddy)',
    seedCost: 25,
    sellPrice: 95,
    growDays: 2,
    color: '#4f9e38',
    stalkColor: '#76b843',
  },
  gehun: {
    label: 'Gehun (Wheat)',
    seedCost: 30,
    sellPrice: 120,
    growDays: 2.5,
    color: '#c9a63a',
    stalkColor: '#deb94e',
  },
  sarson: {
    label: 'Sarson (Mustard)',
    seedCost: 35,
    sellPrice: 135,
    growDays: 2,
    color: '#e6c624',
    stalkColor: '#5c8c2a',
  },
  makka: {
    label: 'Makka (Maize)',
    seedCost: 20,
    sellPrice: 80,
    growDays: 1.8,
    color: '#4d8232',
    stalkColor: '#b5923c',
  },
};

export const CHAI_MENU = [
  { id: 'chai', name: 'Kulhad Chai', price: 10, hunger: 8, thirst: 28, energy: 22, happy: 14 },
  { id: 'samosa', name: 'Garama-garam Samosa (2)', price: 20, hunger: 32, thirst: -4, energy: 14, happy: 16 },
  { id: 'litti', name: 'Desi Ghee Litti-Chokha', price: 40, hunger: 58, thirst: 4, energy: 26, happy: 24 },
  { id: 'sattu', name: 'Thanda Sattu Sharbat', price: 15, hunger: 20, thirst: 45, energy: 16, happy: 12 },
  { id: 'jalebi', name: 'Khasta Jalebi', price: 25, hunger: 24, thirst: -2, energy: 18, happy: 26 },
];

export const KIRANA_ITEMS = [
  { id: 'litti', name: 'Litti-Chokha Pack (Home)', price: 30, desc: '+1 Litti stock for eating at home' },
  { id: 'sattu', name: 'Sattu Packet (1kg)', price: 25, desc: '+1 Sattu stock (+hunger & thirst)' },
  { id: 'seeds', name: 'Kheti Beej Pack (+3)', price: 45, desc: '+3 mixed crop seeds for farming' },
  { id: 'chaiPackets', name: 'Dukan Chai & Ration (+6)', price: 60, desc: '+6 stock to sell in Apni Dukan' },
  { id: 'cow', name: 'Buy Desi Gaay (Cow)', price: 650, desc: 'Daily fresh milk & ₹ income at home!' },
  { id: 'cycle', name: 'Buy Hero Cycle', price: 320, desc: 'Ride fast through Khalilpura galis!' },
  { id: 'danda', name: 'Strong Bamboo Danda (Lathi)', price: 110, desc: 'Action combat stick (+Damage & Reach!)' },
];

export const TOLA_NAMES = [
  'Purab Tola',
  'Paschim Tola',
  'Mandir Gali',
  'Pokhar Kinara',
  'Bazar Patti',
  'Vidyalaya Marg',
  'Imamganj Link Road',
  'Bajitpur Mod',
];

export const MALE_NAMES = [
  'Ramesh', 'Suresh', 'Mahesh', 'Pappu', 'Chintu', 'Guddu', 'Bablu', 'Rajesh', 'Dinesh', 'Birendra',
  'Shyam', 'Ramu', 'Arjun', 'Vikash', 'Santosh', 'Pankaj', 'Manoj', 'Deepak', 'Ashok', 'Upendra',
  'Satish', 'Kailash', 'Jitendra', 'Mithilesh', 'Niraj', 'Anil', 'Binod', 'Raju', 'Sonu', 'Monu',
  'Arvind', 'Prakash', 'Harendra', 'Ravindra', 'Kamlesh', 'Dharmendra', 'Sanjay', 'Vijay', 'Sunil',
  'Rohan', 'Aditya', 'Aman', 'Kishan', 'Md. Iqbal', 'Md. Aslam', 'Md. Salman', 'Md. Tariq', 'Md. Imran',
  'Md. Rashid', 'Md. Sajid', 'Nizam', 'Rafiq', 'Shakil', 'Harish', 'Gopal', 'Lalan', 'Shivam',
];

export const FEMALE_NAMES = [
  'Sunita', 'Anita', 'Kavita', 'Geeta', 'Seema', 'Meena', 'Rekha', 'Babita', 'Savita', 'Puja',
  'Priya', 'Neha', 'Kajal', 'Soni', 'Rinki', 'Pinki', 'Kiran', 'Asha', 'Usha', 'Pushpa',
  'Rina', 'Lata', 'Gudia', 'Khushboo', 'Shabnam', 'Ruksana', 'Nasrin', 'Fatima', 'Salma', 'Zoya',
  'Aarti', 'Jyoti', 'Manju', 'Shanti', 'Radha', 'Kamla', 'Durgawati', 'Phoolwati', 'Rani', 'Nisha',
];

export const SURNAMES = [
  'Yadav', 'Singh', 'Kumar', 'Prasad', 'Verma', 'Mahto', 'Paswan', 'Ram', 'Sharma', 'Thakur',
  'Gupta', 'Saw', 'Khan', 'Ansari', 'Sheikh', 'Alam', 'Pandey', 'Mishra', 'Jha', 'Das',
];

export const DIALOGUES: Record<string, string[]> = {
  farmer: [
    'Pranam! Is saal dhaan ka fasal badhiya lag raha hai.',
    'Subah se khet me paani pataye hain, ab thoda chai piyenge.',
    'Arwal mandi me gehun ka daam acha mil raha hai aaj.',
    'Barish thoda aur ho jaye toh sarson aur makka chamak jayega!',
    'Pokhar ke paas naya tubewell lagne wala hai, bahut aaram hoga.',
  ],
  shopkeeper: [
    'Aaiye bhai! Taaza kulhad chai aur garama-garam samosa hai!',
    'Udhaar nahi chalega aaj, par aap apne gaon ke hain!',
    'Bajitpur mod se aate-jaate sab log yahin rukte hain.',
    'Apni dukan bhi khol lo, bazar me achha kamai hota hai.',
  ],
  student: [
    'Bhag ke school ja raha hoon, Masterji late hone par daantenge!',
    'Chhutti me gully cricket khelna hai? Chowk pe milna!',
    'Kal science ka test hai, par hum padh liye hain.',
    'Samudayik Bhawan ke paas aaj gilli-danda tournament hai!',
  ],
  homemaker: [
    'Chapa-kal se paani laakar abhi litti-chokha bana rahe hain.',
    'Aaj shaam ko Devi Mandir me deep jalane jana hai.',
    'Barsat ka mausam aane wala hai, chhat pe papad sukha lo.',
    'Aangan me sab bachche khel rahe hain, ghar me raunak hai.',
  ],
  elder: [
    'Khush raho beta! Hamara Khalilpura bahut pyara gaon hai.',
    'Peepal ki chhaon me baithne se saari thakaan utar jati hai.',
    'Humare zamane me sirf kachchi sadak thi, ab pakki dhalai ho gayi.',
    'Mehnat aur imandari se zindagi jeena, yahi sabse badi daulat hai.',
  ],
  worker: [
    'Aiyara aur Arwal road par aaj kaam bahut tezi se chal raha hai.',
    'BR-56 wala auto abhi bajitpur mod par khada tha.',
    'Din bhar kaam karke shaam ko pokhar kinare thandi hawa lagti hai.',
    'Chhat dhalai ka eent bhatta se abhi aaya hai.',
  ],
};

export const HOUSE_WALL_PALETTE = [
  '#c97d5a', // weathered terracotta
  '#dfd2b4', // warm lime cream
  '#c8c4a6', // muted sandstone
  '#9bbad0', // rural Bihar sky blue
  '#b6caa8', // faded mint green
  '#dec299', // warm ochre
  '#d29e88', // dusty rose plaster
  '#bfb8ad', // bare cement grey
];

export const NPC_TOP_COLORS = [
  0xd9483b, 0x2e86ab, 0xf2a900, 0x4ca36d, 0x8f3f71, 0xe87a24, 0xf5f0e1, 0x1d4e89, 0xb8336a, 0x6b8e23,
  0xc93b52, 0x2a9d8f, 0xe76f51, 0x457b9d,
];

export const NPC_BOTTOM_COLORS = [
  0xf2eadc, 0x3b4d63, 0x544032, 0x6b705c, 0x264653, 0x8d5b4c, 0xd8d0c0, 0x2b2d42,
];

export const NPC_SKIN_COLORS = [0x8d5a3b, 0x9c6644, 0x7a4a2e, 0xad7551, 0x6e4228, 0xb57f59];
