/**
 * Comprehensive Bangladesh Administrative Geographic Dataset & Address Utilities
 * Includes 8 Divisions, 64 Districts, and comprehensive Upazilas/Thanas.
 */

export interface StructuredAddress {
  country?: string;
  division?: string;
  district?: string;
  upazila?: string;
  postOffice?: string;
  villageRoad?: string;
  // For international addresses
  stateProvince?: string;
  city?: string;
  postalCode?: string;
}

export const COUNTRIES = [
  "Bangladesh",
  "India",
  "Pakistan",
  "Saudi Arabia",
  "United Arab Emirates",
  "Qatar",
  "Kuwait",
  "Oman",
  "Bahrain",
  "Malaysia",
  "Singapore",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "Other",
] as const;

export interface DivisionItem {
  id: string;
  name: string;
}

export interface DistrictItem {
  id: string;
  divisionId: string;
  name: string;
}

export interface UpazilaItem {
  id: string;
  districtId: string;
  name: string;
}

export const DIVISIONS: DivisionItem[] = [
  { id: "dhaka", name: "Dhaka" },
  { id: "chattogram", name: "Chattogram" },
  { id: "rajshahi", name: "Rajshahi" },
  { id: "khulna", name: "Khulna" },
  { id: "barishal", name: "Barishal" },
  { id: "sylhet", name: "Sylhet" },
  { id: "rangpur", name: "Rangpur" },
  { id: "mymensingh", name: "Mymensingh" },
];

export const DISTRICTS: DistrictItem[] = [
  // Dhaka Division
  { id: "dhaka", divisionId: "dhaka", name: "Dhaka" },
  { id: "gazipur", divisionId: "dhaka", name: "Gazipur" },
  { id: "narayanganj", divisionId: "dhaka", name: "Narayanganj" },
  { id: "narsingdi", divisionId: "dhaka", name: "Narsingdi" },
  { id: "tangail", divisionId: "dhaka", name: "Tangail" },
  { id: "kishoreganj", divisionId: "dhaka", name: "Kishoreganj" },
  { id: "manikganj", divisionId: "dhaka", name: "Manikganj" },
  { id: "munshiganj", divisionId: "dhaka", name: "Munshiganj" },
  { id: "rajbari", divisionId: "dhaka", name: "Rajbari" },
  { id: "madaripur", divisionId: "dhaka", name: "Madaripur" },
  { id: "gopalganj", divisionId: "dhaka", name: "Gopalganj" },
  { id: "faridpur", divisionId: "dhaka", name: "Faridpur" },
  { id: "shariatpur", divisionId: "dhaka", name: "Shariatpur" },

  // Chattogram Division
  { id: "chattogram", divisionId: "chattogram", name: "Chattogram" },
  { id: "coxsbazar", divisionId: "chattogram", name: "Cox's Bazar" },
  { id: "cumilla", divisionId: "chattogram", name: "Cumilla" },
  { id: "feni", divisionId: "chattogram", name: "Feni" },
  { id: "brahmanbaria", divisionId: "chattogram", name: "Brahmanbaria" },
  { id: "noakhali", divisionId: "chattogram", name: "Noakhali" },
  { id: "chandpur", divisionId: "chattogram", name: "Chandpur" },
  { id: "lakshmipur", divisionId: "chattogram", name: "Lakshmipur" },
  { id: "rangamati", divisionId: "chattogram", name: "Rangamati" },
  { id: "bandarban", divisionId: "chattogram", name: "Bandarban" },
  { id: "khagrachhari", divisionId: "chattogram", name: "Khagrachhari" },

  // Rajshahi Division
  { id: "rajshahi", divisionId: "rajshahi", name: "Rajshahi" },
  { id: "bogura", divisionId: "rajshahi", name: "Bogura" },
  { id: "pabna", divisionId: "rajshahi", name: "Pabna" },
  { id: "sirajganj", divisionId: "rajshahi", name: "Sirajganj" },
  { id: "naogaon", divisionId: "rajshahi", name: "Naogaon" },
  { id: "natore", divisionId: "rajshahi", name: "Natore" },
  { id: "joypurhat", divisionId: "rajshahi", name: "Joypurhat" },
  { id: "chapainawabganj", divisionId: "rajshahi", name: "Chapainawabganj" },

  // Khulna Division
  { id: "khulna", divisionId: "khulna", name: "Khulna" },
  { id: "jashore", divisionId: "khulna", name: "Jashore" },
  { id: "satkhira", divisionId: "khulna", name: "Satkhira" },
  { id: "bagerhat", divisionId: "khulna", name: "Bagerhat" },
  { id: "kushtia", divisionId: "khulna", name: "Kushtia" },
  { id: "chuadanga", divisionId: "khulna", name: "Chuadanga" },
  { id: "meherpur", divisionId: "khulna", name: "Meherpur" },
  { id: "jhenaidah", divisionId: "khulna", name: "Jhenaidah" },
  { id: "magura", divisionId: "khulna", name: "Magura" },
  { id: "narail", divisionId: "khulna", name: "Narail" },

  // Barishal Division
  { id: "barishal", divisionId: "barishal", name: "Barishal" },
  { id: "bhola", divisionId: "barishal", name: "Bhola" },
  { id: "patuakhali", divisionId: "barishal", name: "Patuakhali" },
  { id: "pirojpur", divisionId: "barishal", name: "Pirojpur" },
  { id: "jhalokati", divisionId: "barishal", name: "Jhalokati" },
  { id: "barguna", divisionId: "barishal", name: "Barguna" },

  // Sylhet Division
  { id: "sylhet", divisionId: "sylhet", name: "Sylhet" },
  { id: "moulvibazar", divisionId: "sylhet", name: "Moulvibazar" },
  { id: "habiganj", divisionId: "sylhet", name: "Habiganj" },
  { id: "sunamganj", divisionId: "sylhet", name: "Sunamganj" },

  // Rangpur Division
  { id: "rangpur", divisionId: "rangpur", name: "Rangpur" },
  { id: "dinajpur", divisionId: "rangpur", name: "Dinajpur" },
  { id: "gaibandha", divisionId: "rangpur", name: "Gaibandha" },
  { id: "kurigram", divisionId: "rangpur", name: "Kurigram" },
  { id: "nilphamari", divisionId: "rangpur", name: "Nilphamari" },
  { id: "panchagarh", divisionId: "rangpur", name: "Panchagarh" },
  { id: "thakurgaon", divisionId: "rangpur", name: "Thakurgaon" },
  { id: "lalmonirhat", divisionId: "rangpur", name: "Lalmonirhat" },

  // Mymensingh Division
  { id: "mymensingh", divisionId: "mymensingh", name: "Mymensingh" },
  { id: "jamalpur", divisionId: "mymensingh", name: "Jamalpur" },
  { id: "netrokona", divisionId: "mymensingh", name: "Netrokona" },
  { id: "sherpur", divisionId: "mymensingh", name: "Sherpur" },
];

export const UPAZILAS: UpazilaItem[] = [
  // --- Dhaka District ---
  { id: "dhanmondi", districtId: "dhaka", name: "Dhanmondi" },
  { id: "mirpur", districtId: "dhaka", name: "Mirpur" },
  { id: "gulshan", districtId: "dhaka", name: "Gulshan" },
  { id: "uttara", districtId: "dhaka", name: "Uttara" },
  { id: "mohammadpur", districtId: "dhaka", name: "Mohammadpur" },
  { id: "motijheel", districtId: "dhaka", name: "Motijheel" },
  { id: "banani", districtId: "dhaka", name: "Banani" },
  { id: "badda", districtId: "dhaka", name: "Badda" },
  { id: "khilgaon", districtId: "dhaka", name: "Khilgaon" },
  { id: "paltan", districtId: "dhaka", name: "Paltan" },
  { id: "ramna", districtId: "dhaka", name: "Ramna" },
  { id: "shahbagh", districtId: "dhaka", name: "Shahbagh" },
  { id: "lalbagh", districtId: "dhaka", name: "Lalbagh" },
  { id: "tejgaon", districtId: "dhaka", name: "Tejgaon" },
  { id: "jatrabari", districtId: "dhaka", name: "Jatrabari" },
  { id: "demra", districtId: "dhaka", name: "Demra" },
  { id: "sutrapur", districtId: "dhaka", name: "Sutrapur" },
  { id: "kotwali_dhaka", districtId: "dhaka", name: "Kotwali" },
  { id: "hazaribagh", districtId: "dhaka", name: "Hazaribagh" },
  { id: "kamrangirchar", districtId: "dhaka", name: "Kamrangirchar" },
  { id: "sabujbagh", districtId: "dhaka", name: "Sabujbagh" },
  { id: "kafrul", districtId: "dhaka", name: "Kafrul" },
  { id: "cantonment", districtId: "dhaka", name: "Cantonment" },
  { id: "pallabi", districtId: "dhaka", name: "Pallabi" },
  { id: "dakshinkhan", districtId: "dhaka", name: "Dakshinkhan" },
  { id: "uttarkhan", districtId: "dhaka", name: "Uttarkhan" },
  { id: "turag", districtId: "dhaka", name: "Turag" },
  { id: "bhatara", districtId: "dhaka", name: "Bhatara" },
  { id: "rampura", districtId: "dhaka", name: "Rampura" },
  { id: "mugda", districtId: "dhaka", name: "Mugda" },
  { id: "rupnagar", districtId: "dhaka", name: "Rupnagar" },
  { id: "khilkhet", districtId: "dhaka", name: "Khilkhet" },
  { id: "kadamtali", districtId: "dhaka", name: "Kadamtali" },
  { id: "gendaria", districtId: "dhaka", name: "Gendaria" },
  { id: "wari", districtId: "dhaka", name: "Wari" },
  { id: "shyampur", districtId: "dhaka", name: "Shyampur" },
  { id: "savar", districtId: "dhaka", name: "Savar" },
  { id: "dhamrai", districtId: "dhaka", name: "Dhamrai" },
  { id: "keraniganj", districtId: "dhaka", name: "Keraniganj" },
  { id: "dohar", districtId: "dhaka", name: "Dohar" },
  { id: "nawabganj_dhaka", districtId: "dhaka", name: "Nawabganj" },

  // --- Gazipur District ---
  { id: "gazipur_sadar", districtId: "gazipur", name: "Gazipur Sadar" },
  { id: "tongi", districtId: "gazipur", name: "Tongi" },
  { id: "kaliakair", districtId: "gazipur", name: "Kaliakair" },
  { id: "kaliganj_gazipur", districtId: "gazipur", name: "Kaliganj" },
  { id: "kapasia", districtId: "gazipur", name: "Kapasia" },
  { id: "sreepur_gazipur", districtId: "gazipur", name: "Sreepur" },

  // --- Narayanganj District ---
  { id: "narayanganj_sadar", districtId: "narayanganj", name: "Narayanganj Sadar" },
  { id: "bandar", districtId: "narayanganj", name: "Bandar" },
  { id: "fatullah", districtId: "narayanganj", name: "Fatullah" },
  { id: "siddhirganj", districtId: "narayanganj", name: "Siddhirganj" },
  { id: "rupganj", districtId: "narayanganj", name: "Rupganj" },
  { id: "araihazar", districtId: "narayanganj", name: "Araihazar" },
  { id: "sonargaon", districtId: "narayanganj", name: "Sonargaon" },

  // --- Narsingdi District ---
  { id: "narsingdi_sadar", districtId: "narsingdi", name: "Narsingdi Sadar" },
  { id: "belabo", districtId: "narsingdi", name: "Belabo" },
  { id: "monohardi", districtId: "narsingdi", name: "Monohardi" },
  { id: "palash", districtId: "narsingdi", name: "Palash" },
  { id: "raipura", districtId: "narsingdi", name: "Raipura" },
  { id: "shibpur", districtId: "narsingdi", name: "Shibpur" },

  // --- Tangail District ---
  { id: "tangail_sadar", districtId: "tangail", name: "Tangail Sadar" },
  { id: "basail", districtId: "tangail", name: "Basail" },
  { id: "bhuapur", districtId: "tangail", name: "Bhuapur" },
  { id: "delduar", districtId: "tangail", name: "Delduar" },
  { id: "ghatail", districtId: "tangail", name: "Ghatail" },
  { id: "gopalpur", districtId: "tangail", name: "Gopalpur" },
  { id: "kalihati", districtId: "tangail", name: "Kalihati" },
  { id: "madhupur", districtId: "tangail", name: "Madhupur" },
  { id: "mirzapur", districtId: "tangail", name: "Mirzapur" },
  { id: "nagarpur", districtId: "tangail", name: "Nagarpur" },
  { id: "sakhipur", districtId: "tangail", name: "Sakhipur" },
  { id: "dhanbari", districtId: "tangail", name: "Dhanbari" },

  // --- Kishoreganj District ---
  { id: "kishoreganj_sadar", districtId: "kishoreganj", name: "Kishoreganj Sadar" },
  { id: "austagram", districtId: "kishoreganj", name: "Austagram" },
  { id: "bajitpur", districtId: "kishoreganj", name: "Bajitpur" },
  { id: "bhairab", districtId: "kishoreganj", name: "Bhairab" },
  { id: "hossainpur", districtId: "kishoreganj", name: "Hossainpur" },
  { id: "itna", districtId: "kishoreganj", name: "Itna" },
  { id: "karimganj", districtId: "kishoreganj", name: "Karimganj" },
  { id: "katiadi", districtId: "kishoreganj", name: "Katiadi" },
  { id: "kuliarchar", districtId: "kishoreganj", name: "Kuliarchar" },
  { id: "mithamain", districtId: "kishoreganj", name: "Mithamain" },
  { id: "nikli", districtId: "kishoreganj", name: "Nikli" },
  { id: "pakundia", districtId: "kishoreganj", name: "Pakundia" },
  { id: "tarail", districtId: "kishoreganj", name: "Tarail" },

  // --- Manikganj District ---
  { id: "manikganj_sadar", districtId: "manikganj", name: "Manikganj Sadar" },
  { id: "singair", districtId: "manikganj", name: "Singair" },
  { id: "shivalaya", districtId: "manikganj", name: "Shivalaya" },
  { id: "saturia", districtId: "manikganj", name: "Saturia" },
  { id: "harirampur", districtId: "manikganj", name: "Harirampur" },
  { id: "ghior", districtId: "manikganj", name: "Ghior" },
  { id: "daulatpur_manikganj", districtId: "manikganj", name: "Daulatpur" },

  // --- Munshiganj District ---
  { id: "munshiganj_sadar", districtId: "munshiganj", name: "Munshiganj Sadar" },
  { id: "gazaria", districtId: "munshiganj", name: "Gazaria" },
  { id: "lohajang", districtId: "munshiganj", name: "Lohajang" },
  { id: "serajdikhan", districtId: "munshiganj", name: "Sirajdikhan" },
  { id: "sreenagar", districtId: "munshiganj", name: "Sreenagar" },
  { id: "tongibari", districtId: "munshiganj", name: "Tongibari" },

  // --- Faridpur, Rajbari, Madaripur, Gopalganj, Shariatpur ---
  { id: "faridpur_sadar", districtId: "faridpur", name: "Faridpur Sadar" },
  { id: "boalmari", districtId: "faridpur", name: "Boalmari" },
  { id: "alfadanga", districtId: "faridpur", name: "Alfadanga" },
  { id: "madhukhali", districtId: "faridpur", name: "Madhukhali" },
  { id: "bhanga", districtId: "faridpur", name: "Bhanga" },
  { id: "nagarkanda", districtId: "faridpur", name: "Nagarkanda" },
  { id: "charbhadrasan", districtId: "faridpur", name: "Charbhadrasan" },
  { id: "sadarpur", districtId: "faridpur", name: "Sadarpur" },
  { id: "saltha", districtId: "faridpur", name: "Saltha" },

  { id: "rajbari_sadar", districtId: "rajbari", name: "Rajbari Sadar" },
  { id: "goalanda", districtId: "rajbari", name: "Goalanda" },
  { id: "pangsha", districtId: "rajbari", name: "Pangsha" },
  { id: "baliakandi", districtId: "rajbari", name: "Baliakandi" },
  { id: "kalukhali", districtId: "rajbari", name: "Kalukhali" },

  { id: "madaripur_sadar", districtId: "madaripur", name: "Madaripur Sadar" },
  { id: "shibchar", districtId: "madaripur", name: "Shibchar" },
  { id: "kalkini", districtId: "madaripur", name: "Kalkini" },
  { id: "rajoir", districtId: "madaripur", name: "Rajoir" },

  { id: "gopalganj_sadar", districtId: "gopalganj", name: "Gopalganj Sadar" },
  { id: "kashiani", districtId: "gopalganj", name: "Kashiani" },
  { id: "kotalipara", districtId: "gopalganj", name: "Kotalipara" },
  { id: "muksudpur", districtId: "gopalganj", name: "Muksudpur" },
  { id: "tungipara", districtId: "gopalganj", name: "Tungipara" },

  { id: "shariatpur_sadar", districtId: "shariatpur", name: "Shariatpur Sadar" },
  { id: "damudya", districtId: "shariatpur", name: "Damudya" },
  { id: "naria", districtId: "shariatpur", name: "Naria" },
  { id: "janjira", districtId: "shariatpur", name: "Janjira" },
  { id: "bhedarganj", districtId: "shariatpur", name: "Bhedarganj" },
  { id: "gosairhat", districtId: "shariatpur", name: "Gosairhat" },

  // --- Chattogram District ---
  { id: "kotwali_ctg", districtId: "chattogram", name: "Kotwali" },
  { id: "panchlaish", districtId: "chattogram", name: "Panchlaish" },
  { id: "pahartali", districtId: "chattogram", name: "Pahartali" },
  { id: "chandgaon", districtId: "chattogram", name: "Chandgaon" },
  { id: "double_mooring", districtId: "chattogram", name: "Double Mooring" },
  { id: "halishahar", districtId: "chattogram", name: "Halishahar" },
  { id: "patenga", districtId: "chattogram", name: "Patenga" },
  { id: "bayazid", districtId: "chattogram", name: "Bayazid Bostami" },
  { id: "khulshi", districtId: "chattogram", name: "Khulshi" },
  { id: "bakalia", districtId: "chattogram", name: "Bakalia" },
  { id: "karnaphuli", districtId: "chattogram", name: "Karnaphuli" },
  { id: "anwara", districtId: "chattogram", name: "Anwara" },
  { id: "banshkhali", districtId: "chattogram", name: "Banshkhali" },
  { id: "boalkhali", districtId: "chattogram", name: "Boalkhali" },
  { id: "chandanaish", districtId: "chattogram", name: "Chandanaish" },
  { id: "fatikchhari", districtId: "chattogram", name: "Fatikchhari" },
  { id: "hathazari", districtId: "chattogram", name: "Hathazari" },
  { id: "lohagara", districtId: "chattogram", name: "Lohagara" },
  { id: "mirsharai", districtId: "chattogram", name: "Mirsharai" },
  { id: "patiya", districtId: "chattogram", name: "Patiya" },
  { id: "ragunia", districtId: "chattogram", name: "Rangunia" },
  { id: "raozan", districtId: "chattogram", name: "Raozan" },
  { id: "sandwip", districtId: "chattogram", name: "Sandwip" },
  { id: "satkania", districtId: "chattogram", name: "Satkania" },
  { id: "sitakunda", districtId: "chattogram", name: "Sitakunda" },

  // --- Cumilla District ---
  { id: "cumilla_adarsha_sadar", districtId: "cumilla", name: "Cumilla Adarsha Sadar" },
  { id: "cumilla_sadar_dakshin", districtId: "cumilla", name: "Cumilla Sadar Dakshin" },
  { id: "daudkandi", districtId: "cumilla", name: "Daudkandi" },
  { id: "chandina", districtId: "cumilla", name: "Chandina" },
  { id: "debidwar", districtId: "cumilla", name: "Debidwar" },
  { id: "homna", districtId: "cumilla", name: "Homna" },
  { id: "muradnagar", districtId: "cumilla", name: "Muradnagar" },
  { id: "burichang", districtId: "cumilla", name: "Burichang" },
  { id: "brahmanpara", districtId: "cumilla", name: "Brahmanpara" },
  { id: "chauddagram", districtId: "cumilla", name: "Chauddagram" },
  { id: "laksam", districtId: "cumilla", name: "Laksam" },
  { id: "barura", districtId: "cumilla", name: "Barura" },
  { id: "nangalkot", districtId: "cumilla", name: "Nangalkot" },
  { id: "meghna", districtId: "cumilla", name: "Meghna" },
  { id: "titas", districtId: "cumilla", name: "Titas" },
  { id: "monohargonj", districtId: "cumilla", name: "Monohargonj" },
  { id: "lalmai", districtId: "cumilla", name: "Lalmai" },

  // --- Cox's Bazar, Feni, Brahmanbaria, Noakhali, Chandpur, Lakshmipur ---
  { id: "coxsbazar_sadar", districtId: "coxsbazar", name: "Cox's Bazar Sadar" },
  { id: "chakaria", districtId: "coxsbazar", name: "Chakaria" },
  { id: "kutubdia", districtId: "coxsbazar", name: "Kutubdia" },
  { id: "maheshkhali", districtId: "coxsbazar", name: "Maheshkhali" },
  { id: "ramu", districtId: "coxsbazar", name: "Ramu" },
  { id: "teknaf", districtId: "coxsbazar", name: "Teknaf" },
  { id: "ukhiya", districtId: "coxsbazar", name: "Ukhiya" },
  { id: "pekua", districtId: "coxsbazar", name: "Pekua" },

  { id: "feni_sadar", districtId: "feni", name: "Feni Sadar" },
  { id: "chhagalnaiya", districtId: "feni", name: "Chhagalnaiya" },
  { id: "daganbhuiyan", districtId: "feni", name: "Daganbhuiyan" },
  { id: "parshuram", districtId: "feni", name: "Parshuram" },
  { id: "fulgazi", districtId: "feni", name: "Fulgazi" },
  { id: "sonagazi", districtId: "feni", name: "Sonagazi" },

  { id: "brahmanbaria_sadar", districtId: "brahmanbaria", name: "Brahmanbaria Sadar" },
  { id: "ashuganj", districtId: "brahmanbaria", name: "Ashuganj" },
  { id: "nasirnagar", districtId: "brahmanbaria", name: "Nasirnagar" },
  { id: "nabinagar", districtId: "brahmanbaria", name: "Nabinagar" },
  { id: "sarail", districtId: "brahmanbaria", name: "Sarail" },
  { id: "kasba", districtId: "brahmanbaria", name: "Kasba" },
  { id: "akhashra", districtId: "brahmanbaria", name: "Akhaura" },
  { id: "bancharampur", districtId: "brahmanbaria", name: "Bancharampur" },
  { id: "bijoynagar", districtId: "brahmanbaria", name: "Bijoynagar" },

  { id: "noakhali_sadar", districtId: "noakhali", name: "Noakhali Sadar (Sudharam)" },
  { id: "begumganj", districtId: "noakhali", name: "Begumganj" },
  { id: "chatkhil", districtId: "noakhali", name: "Chatkhil" },
  { id: "companiganj_noakhali", districtId: "noakhali", name: "Companiganj" },
  { id: "hatiya", districtId: "noakhali", name: "Hatiya" },
  { id: "senbagh", districtId: "noakhali", name: "Senbagh" },
  { id: "sonaimuri", districtId: "noakhali", name: "Sonaimuri" },
  { id: "subarnachar", districtId: "noakhali", name: "Subarnachar" },
  { id: "kabirhat", districtId: "noakhali", name: "Kabirhat" },

  { id: "chandpur_sadar", districtId: "chandpur", name: "Chandpur Sadar" },
  { id: "faridganj", districtId: "chandpur", name: "Faridganj" },
  { id: "haimchar", districtId: "chandpur", name: "Haimchar" },
  { id: "haziganj", districtId: "chandpur", name: "Haziganj" },
  { id: "kachua_chandpur", districtId: "chandpur", name: "Kachua" },
  { id: "matlab_dakshin", districtId: "chandpur", name: "Matlab Dakshin" },
  { id: "matlab_uttar", districtId: "chandpur", name: "Matlab Uttar" },
  { id: "shahrasti", districtId: "chandpur", name: "Shahrasti" },

  { id: "lakshmipur_sadar", districtId: "lakshmipur", name: "Lakshmipur Sadar" },
  { id: "raipur", districtId: "lakshmipur", name: "Raipur" },
  { id: "ramganj", districtId: "lakshmipur", name: "Ramganj" },
  { id: "ramgati", districtId: "lakshmipur", name: "Ramgati" },
  { id: "kamalnagar", districtId: "lakshmipur", name: "Kamalnagar" },

  // --- Hill Tracts ---
  { id: "rangamati_sadar", districtId: "rangamati", name: "Rangamati Sadar" },
  { id: "kaptai", districtId: "rangamati", name: "Kaptai" },
  { id: "baghaichhari", districtId: "rangamati", name: "Baghaichhari" },
  { id: "bandarban_sadar", districtId: "bandarban", name: "Bandarban Sadar" },
  { id: "lama", districtId: "bandarban", name: "Lama" },
  { id: "khagrachhari_sadar", districtId: "khagrachhari", name: "Khagrachhari Sadar" },
  { id: "dighinala", districtId: "khagrachhari", name: "Dighinala" },

  // --- Rajshahi, Bogura, Pabna, Sirajganj, etc. ---
  { id: "boalia", districtId: "rajshahi", name: "Boalia" },
  { id: "rajpara", districtId: "rajshahi", name: "Rajpara" },
  { id: "motihar", districtId: "rajshahi", name: "Motihar" },
  { id: "shah_makhdum", districtId: "rajshahi", name: "Shah Makhdum" },
  { id: "paba", districtId: "rajshahi", name: "Paba" },
  { id: "bagha", districtId: "rajshahi", name: "Bagha" },
  { id: "bagmara", districtId: "rajshahi", name: "Bagmara" },
  { id: "charghat", districtId: "rajshahi", name: "Charghat" },
  { id: "durgapur_rajshahi", districtId: "rajshahi", name: "Durgapur" },
  { id: "godagari", districtId: "rajshahi", name: "Godagari" },
  { id: "mohanpur", districtId: "rajshahi", name: "Mohanpur" },
  { id: "puthia", districtId: "rajshahi", name: "Puthia" },
  { id: "tanore", districtId: "rajshahi", name: "Tanore" },

  { id: "bogura_sadar", districtId: "bogura", name: "Bogura Sadar" },
  { id: "adamdighi", districtId: "bogura", name: "Adamdighi" },
  { id: "dhunat", districtId: "bogura", name: "Dhunat" },
  { id: "dhupchanchia", districtId: "bogura", name: "Dhupchanchia" },
  { id: "gabtali", districtId: "bogura", name: "Gabtali" },
  { id: "kahaloo", districtId: "bogura", name: "Kahaloo" },
  { id: "nandigram", districtId: "bogura", name: "Nandigram" },
  { id: "sariakandi", districtId: "bogura", name: "Sariakandi" },
  { id: "shajahanpur", districtId: "bogura", name: "Shajahanpur" },
  { id: "sherpur_bogura", districtId: "bogura", name: "Sherpur" },
  { id: "shibganj_bogura", districtId: "bogura", name: "Shibganj" },
  { id: "sonatala", districtId: "bogura", name: "Sonatala" },

  { id: "pabna_sadar", districtId: "pabna", name: "Pabna Sadar" },
  { id: "atgharia", districtId: "pabna", name: "Atgharia" },
  { id: "bera", districtId: "pabna", name: "Bera" },
  { id: "bhangura", districtId: "pabna", name: "Bhangura" },
  { id: "chatmohar", districtId: "pabna", name: "Chatmohar" },
  { id: "faridpur_pabna", districtId: "pabna", name: "Faridpur" },
  { id: "ishwardi", districtId: "pabna", name: "Ishwardi" },
  { id: "santhia", districtId: "pabna", name: "Santhia" },
  { id: "sujanagar", districtId: "pabna", name: "Sujanagar" },

  { id: "sirajganj_sadar", districtId: "sirajganj", name: "Sirajganj Sadar" },
  { id: "belkuchi", districtId: "sirajganj", name: "Belkuchi" },
  { id: "chauhali", districtId: "sirajganj", name: "Chauhali" },
  { id: "kamarkhanda", districtId: "sirajganj", name: "Kamarkhanda" },
  { id: "kazipur", districtId: "sirajganj", name: "Kazipur" },
  { id: "royganj", districtId: "sirajganj", name: "Royganj" },
  { id: "shahjadpur", districtId: "sirajganj", name: "Shahjadpur" },
  { id: "tarash", districtId: "sirajganj", name: "Tarash" },
  { id: "ullapara", districtId: "sirajganj", name: "Ullapara" },

  { id: "naogaon_sadar", districtId: "naogaon", name: "Naogaon Sadar" },
  { id: "natore_sadar", districtId: "natore", name: "Natore Sadar" },
  { id: "joypurhat_sadar", districtId: "joypurhat", name: "Joypurhat Sadar" },
  { id: "chapainawabganj_sadar", districtId: "chapainawabganj", name: "Chapainawabganj Sadar" },

  // --- Khulna, Jashore, Satkhira, Kushtia, etc. ---
  { id: "khulna_sadar", districtId: "khulna", name: "Khulna Sadar" },
  { id: "sonadanga", districtId: "khulna", name: "Sonadanga" },
  { id: "khalishpur", districtId: "khulna", name: "Khalishpur" },
  { id: "daulatpur_khulna", districtId: "khulna", name: "Daulatpur" },
  { id: "dumuria", districtId: "khulna", name: "Dumuria" },
  { id: "batiaghata", districtId: "khulna", name: "Batiaghata" },
  { id: "paikgachha", districtId: "khulna", name: "Paikgachha" },
  { id: "koyra", districtId: "khulna", name: "Koyra" },
  { id: "rupsha", districtId: "khulna", name: "Rupsha" },

  { id: "jashore_sadar", districtId: "jashore", name: "Jashore Sadar" },
  { id: "abhaynagar", districtId: "jashore", name: "Abhaynagar" },
  { id: "bagherpara", districtId: "jashore", name: "Bagherpara" },
  { id: "chowgacha", districtId: "jashore", name: "Chowgacha" },
  { id: "jhikargachha", districtId: "jashore", name: "Jhikargachha" },
  { id: "keshabpur", districtId: "jashore", name: "Keshabpur" },
  { id: "manirampur", districtId: "jashore", name: "Manirampur" },
  { id: "sharsha", districtId: "jashore", name: "Sharsha" },

  { id: "satkhira_sadar", districtId: "satkhira", name: "Satkhira Sadar" },
  { id: "assasuni", districtId: "satkhira", name: "Assasuni" },
  { id: "debhatta", districtId: "satkhira", name: "Debhatta" },
  { id: "kalaroa", districtId: "satkhira", name: "Kalaroa" },
  { id: "kaliganj_satkhira", districtId: "satkhira", name: "Kaliganj" },
  { id: "shyamnagar", districtId: "satkhira", name: "Shyamnagar" },
  { id: "tala", districtId: "satkhira", name: "Tala" },

  { id: "kushtia_sadar", districtId: "kushtia", name: "Kushtia Sadar" },
  { id: "kumarkhali", districtId: "kushtia", name: "Kumarkhali" },
  { id: "daulatpur_kushtia", districtId: "kushtia", name: "Daulatpur" },
  { id: "bheramara", districtId: "kushtia", name: "Bheramara" },
  { id: "mirpur_kushtia", districtId: "kushtia", name: "Mirpur" },
  { id: "khoksa", districtId: "kushtia", name: "Khoksa" },

  { id: "bagerhat_sadar", districtId: "bagerhat", name: "Bagerhat Sadar" },
  { id: "chuadanga_sadar", districtId: "chuadanga", name: "Chuadanga Sadar" },
  { id: "meherpur_sadar", districtId: "meherpur", name: "Meherpur Sadar" },
  { id: "jhenaidah_sadar", districtId: "jhenaidah", name: "Jhenaidah Sadar" },
  { id: "magura_sadar", districtId: "magura", name: "Magura Sadar" },
  { id: "narail_sadar", districtId: "narail", name: "Narail Sadar" },

  // --- Barishal, Bhola, Patuakhali, Pirojpur, etc. ---
  { id: "barishal_sadar", districtId: "barishal", name: "Barishal Sadar (Kotwali)" },
  { id: "bakerganj", districtId: "barishal", name: "Bakerganj" },
  { id: "babuganj", districtId: "barishal", name: "Babuganj" },
  { id: "wazirpur", districtId: "barishal", name: "Wazirpur" },
  { id: "banaripara", districtId: "barishal", name: "Banaripara" },
  { id: "gournadi", districtId: "barishal", name: "Gournadi" },
  { id: "agailjhara", districtId: "barishal", name: "Agailjhara" },
  { id: "mehendiganj", districtId: "barishal", name: "Mehendiganj" },
  { id: "muladi", districtId: "barishal", name: "Muladi" },
  { id: "hizla", districtId: "barishal", name: "Hizla" },

  { id: "bhola_sadar", districtId: "bhola", name: "Bhola Sadar" },
  { id: "burhanuddin", districtId: "bhola", name: "Burhanuddin" },
  { id: "char_fasson", districtId: "bhola", name: "Char Fasson" },
  { id: "daulatkhan", districtId: "bhola", name: "Daulatkhan" },
  { id: "lalmohan", districtId: "bhola", name: "Lalmohan" },
  { id: "manpura", districtId: "bhola", name: "Manpura" },
  { id: "tazumuddin", districtId: "bhola", name: "Tazumuddin" },

  { id: "patuakhali_sadar", districtId: "patuakhali", name: "Patuakhali Sadar" },
  { id: "bauphal", districtId: "patuakhali", name: "Bauphal" },
  { id: "dashmina", districtId: "patuakhali", name: "Dashmina" },
  { id: "galachipa", districtId: "patuakhali", name: "Galachipa" },
  { id: "kalapara", districtId: "patuakhali", name: "Kalapara" },
  { id: "mirzaganj", districtId: "patuakhali", name: "Mirzaganj" },

  { id: "pirojpur_sadar", districtId: "pirojpur", name: "Pirojpur Sadar" },
  { id: "bhandaria", districtId: "pirojpur", name: "Bhandaria" },
  { id: "mathbaria", districtId: "pirojpur", name: "Mathbaria" },
  { id: "nesarabad", districtId: "pirojpur", name: "Nesarabad (Swarupkati)" },

  { id: "jhalokati_sadar", districtId: "jhalokati", name: "Jhalokati Sadar" },
  { id: "nalchity", districtId: "jhalokati", name: "Nalchity" },
  { id: "rajapur", districtId: "jhalokati", name: "Rajapur" },

  { id: "barguna_sadar", districtId: "barguna", name: "Barguna Sadar" },
  { id: "amtali", districtId: "barguna", name: "Amtali" },
  { id: "patharghata", districtId: "barguna", name: "Patharghata" },

  // --- Sylhet, Moulvibazar, Habiganj, Sunamganj ---
  { id: "sylhet_sadar", districtId: "sylhet", name: "Sylhet Sadar" },
  { id: "beanibazar", districtId: "sylhet", name: "Beanibazar" },
  { id: "bishwanath", districtId: "sylhet", name: "Bishwanath" },
  { id: "dakshin_surma", districtId: "sylhet", name: "Dakshin Surma" },
  { id: "fenchuganj", districtId: "sylhet", name: "Fenchuganj" },
  { id: "golapganj", districtId: "sylhet", name: "Golapganj" },
  { id: "gowainghat", districtId: "sylhet", name: "Gowainghat" },
  { id: "jaintiapur", districtId: "sylhet", name: "Jaintiapur" },
  { id: "kanaighat", districtId: "sylhet", name: "Kanaighat" },
  { id: "osmani_nagar", districtId: "sylhet", name: "Osmani Nagar" },
  { id: "zakiganj", districtId: "sylhet", name: "Zakiganj" },

  { id: "moulvibazar_sadar", districtId: "moulvibazar", name: "Moulvibazar Sadar" },
  { id: "sreemangal", districtId: "moulvibazar", name: "Sreemangal" },
  { id: "kamalganj", districtId: "moulvibazar", name: "Kamalganj" },
  { id: "kulaura", districtId: "moulvibazar", name: "Kulaura" },
  { id: "barlekha", districtId: "moulvibazar", name: "Barlekha" },
  { id: "juri", districtId: "moulvibazar", name: "Juri" },
  { id: "rajanagar", districtId: "moulvibazar", name: "Rajnagar" },

  { id: "habiganj_sadar", districtId: "habiganj", name: "Habiganj Sadar" },
  { id: "bahubal", districtId: "habiganj", name: "Bahubal" },
  { id: "chunarughat", districtId: "habiganj", name: "Chunarughat" },
  { id: "madhabpur", districtId: "habiganj", name: "Madhabpur" },
  { id: "nabiganj", districtId: "habiganj", name: "Nabiganj" },

  { id: "sunamganj_sadar", districtId: "sunamganj", name: "Sunamganj Sadar" },
  { id: "chhatak", districtId: "sunamganj", name: "Chhatak" },
  { id: "jagannathpur", districtId: "sunamganj", name: "Jagannathpur" },
  { id: "tahirpur", districtId: "sunamganj", name: "Tahirpur" },

  // --- Rangpur, Dinajpur, Kurigram, Gaibandha, etc. ---
  { id: "rangpur_sadar", districtId: "rangpur", name: "Rangpur Sadar" },
  { id: "badarganj", districtId: "rangpur", name: "Badarganj" },
  { id: "gangachhara", districtId: "rangpur", name: "Gangachhara" },
  { id: "kaunia", districtId: "rangpur", name: "Kaunia" },
  { id: "mithapukur", districtId: "rangpur", name: "Mithapukur" },
  { id: "pirgachha", districtId: "rangpur", name: "Pirgachha" },
  { id: "pirganj_rangpur", districtId: "rangpur", name: "Pirganj" },
  { id: "taraganj", districtId: "rangpur", name: "Taraganj" },

  { id: "dinajpur_sadar", districtId: "dinajpur", name: "Dinajpur Sadar" },
  { id: "birganj", districtId: "dinajpur", name: "Birganj" },
  { id: "biral", districtId: "dinajpur", name: "Biral" },
  { id: "fulbari_dinajpur", districtId: "dinajpur", name: "Fulbari" },
  { id: "parbatipur", districtId: "dinajpur", name: "Parbatipur" },

  { id: "gaibandha_sadar", districtId: "gaibandha", name: "Gaibandha Sadar" },
  { id: "govindaganj", districtId: "gaibandha", name: "Gobindaganj" },
  { id: "sundarganj", districtId: "gaibandha", name: "Sundarganj" },

  { id: "kurigram_sadar", districtId: "kurigram", name: "Kurigram Sadar" },
  { id: "ulipur", districtId: "kurigram", name: "Ulipur" },
  { id: "nageshwari", districtId: "kurigram", name: "Nageshwari" },

  { id: "nilphamari_sadar", districtId: "nilphamari", name: "Nilphamari Sadar" },
  { id: "saidpur", districtId: "nilphamari", name: "Saidpur" },
  { id: "panchagarh_sadar", districtId: "panchagarh", name: "Panchagarh Sadar" },
  { id: "tetulia", districtId: "panchagarh", name: "Tetulia" },
  { id: "thakurgaon_sadar", districtId: "thakurgaon", name: "Thakurgaon Sadar" },
  { id: "pirganj_thakurgaon", districtId: "thakurgaon", name: "Pirganj" },
  { id: "lalmonirhat_sadar", districtId: "lalmonirhat", name: "Lalmonirhat Sadar" },
  { id: "patgram", districtId: "lalmonirhat", name: "Patgram" },

  // --- Mymensingh, Jamalpur, Netrokona, Sherpur ---
  { id: "mymensingh_sadar", districtId: "mymensingh", name: "Mymensingh Sadar (Kotwali)" },
  { id: "muktagachha", districtId: "mymensingh", name: "Muktagachha" },
  { id: "fulbaria", districtId: "mymensingh", name: "Fulbaria" },
  { id: "trishal", districtId: "mymensingh", name: "Trishal" },
  { id: "bhaluka", districtId: "mymensingh", name: "Bhaluka" },
  { id: "gaffargaon", districtId: "mymensingh", name: "Gaffargaon" },
  { id: "ishwarganj", districtId: "mymensingh", name: "Ishwarganj" },
  { id: "phulpur", districtId: "mymensingh", name: "Phulpur" },
  { id: "tarakanda", districtId: "mymensingh", name: "Tarakanda" },
  { id: "haluaghat", districtId: "mymensingh", name: "Haluaghat" },
  { id: "dhobaura", districtId: "mymensingh", name: "Dhobaura" },
  { id: "nandail", districtId: "mymensingh", name: "Nandail" },

  { id: "jamalpur_sadar", districtId: "jamalpur", name: "Jamalpur Sadar" },
  { id: "bakshiganj", districtId: "jamalpur", name: "Bakshiganj" },
  { id: "dewanganj", districtId: "jamalpur", name: "Dewanganj" },
  { id: "islampur", districtId: "jamalpur", name: "Islampur" },
  { id: "madarganj", districtId: "jamalpur", name: "Madarganj" },
  { id: "melandaha", districtId: "jamalpur", name: "Melandaha" },
  { id: "sarishabari", districtId: "jamalpur", name: "Sarishabari" },

  { id: "netrokona_sadar", districtId: "netrokona", name: "Netrokona Sadar" },
  { id: "atpara", districtId: "netrokona", name: "Atpara" },
  { id: "barhatta", districtId: "netrokona", name: "Barhatta" },
  { id: "durgapur_netrokona", districtId: "netrokona", name: "Durgapur" },
  { id: "kalmakanda", districtId: "netrokona", name: "Kalmakanda" },
  { id: "kendua", districtId: "netrokona", name: "Kendua" },
  { id: "madan", districtId: "netrokona", name: "Madan" },
  { id: "mohangonj", districtId: "netrokona", name: "Mohanganj" },
  { id: "purbadhala", districtId: "netrokona", name: "Purbadhala" },

  { id: "sherpur_sadar", districtId: "sherpur", name: "Sherpur Sadar" },
  { id: "jhenaigati", districtId: "sherpur", name: "Jhenaigati" },
  { id: "nakla", districtId: "sherpur", name: "Nakla" },
  { id: "nalitabari", districtId: "sherpur", name: "Nalitabari" },
  { id: "sreebardi", districtId: "sherpur", name: "Sreebardi" },
];

/**
 * Format structured address to single readable English string.
 */
export function formatStructuredAddress(addr: StructuredAddress | string | null | undefined): string {
  if (!addr) return "";
  if (typeof addr === "string") {
    if (addr.startsWith("{") && addr.endsWith("}")) {
      try {
        const parsed = JSON.parse(addr) as StructuredAddress;
        return formatStructuredAddress(parsed);
      } catch {
        return addr;
      }
    }
    return addr;
  }

  const isBd = !addr.country || addr.country === "Bangladesh";

  if (isBd) {
    const parts: string[] = [];
    if (addr.villageRoad?.trim()) parts.push(addr.villageRoad.trim());
    if (addr.postOffice?.trim()) parts.push(`Post Office: ${addr.postOffice.trim()}`);
    if (addr.upazila?.trim()) parts.push(`Upazila: ${addr.upazila.trim()}`);
    if (addr.district?.trim()) parts.push(`District: ${addr.district.trim()}`);
    if (addr.division?.trim() && addr.division.trim() !== addr.district?.trim()) {
      parts.push(`Division: ${addr.division.trim()}`);
    }
    parts.push("Bangladesh");
    return parts.join(", ");
  }

  const parts: string[] = [];
  if (addr.villageRoad?.trim()) parts.push(addr.villageRoad.trim());
  if (addr.city?.trim()) parts.push(addr.city.trim());
  if (addr.stateProvince?.trim()) parts.push(addr.stateProvince.trim());
  if (addr.postalCode?.trim()) parts.push(`Postal Code: ${addr.postalCode.trim()}`);
  if (addr.country?.trim()) parts.push(addr.country.trim());
  return parts.join(", ");
}

/**
 * Parse an address string (JSON or legacy formatted string) into a clean structured object.
 */
export function parseAddressString(raw: string | null | undefined): StructuredAddress {
  const defaultAddr: StructuredAddress = {
    country: "Bangladesh",
    division: "",
    district: "",
    upazila: "",
    postOffice: "",
    villageRoad: "",
  };

  if (!raw || !raw.trim()) return defaultAddr;
  const trimmed = raw.trim();

  // 1. Check if JSON
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      return {
        country: parsed.country || "Bangladesh",
        division: parsed.division || "",
        district: parsed.district || "",
        upazila: parsed.upazila || "",
        postOffice: parsed.postOffice || parsed.post_office || "",
        villageRoad: parsed.villageRoad || parsed.village_road || "",
        stateProvince: parsed.stateProvince || parsed.state_province || "",
        city: parsed.city || "",
        postalCode: parsed.postalCode || parsed.postal_code || "",
      };
    } catch {
      // Fall through to text parsing
    }
  }

  const addr: StructuredAddress = { ...defaultAddr };

  // Check country with word boundaries so e.g. "Indiana" does not match "India"
  for (const c of COUNTRIES) {
    if (c !== "Bangladesh" && new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(trimmed)) {
      addr.country = c;
      break;
    }
  }

  // Extract labeled tags with regex (use word boundaries to avoid 'zila' matching inside 'upazila')
  const postOfficeMatch = trimmed.match(/(?:\bPost Office\b|\bPO\b|\bPostal Code\b|\bZIP\b)\s*:\s*([^,]+)/i);
  if (postOfficeMatch) addr.postOffice = postOfficeMatch[1].trim();

  const upazilaMatch = trimmed.match(/(?:\bUpazila\b|\bThana\b)\s*:\s*([^,]+)/i);
  if (upazilaMatch) addr.upazila = upazilaMatch[1].trim();

  const districtMatch = trimmed.match(/(?:\bDistrict\b|\bZila\b)\s*:\s*([^,]+)/i);
  if (districtMatch) addr.district = districtMatch[1].trim();

  const divisionMatch = trimmed.match(/(?:\bDivision\b)\s*:\s*([^,]+)/i);
  if (divisionMatch) addr.division = divisionMatch[1].trim();

  // Match division from catalog if not matched
  if (!addr.division) {
    for (const div of DIVISIONS) {
      if (new RegExp(`\\b${div.name}\\b`, "i").test(trimmed)) {
        addr.division = div.name;
        break;
      }
    }
  }

  // Match district from catalog if not matched.
  // When multiple candidates appear (e.g. "Noakhali, Chattogram" where Chattogram is the division),
  // prefer candidates that do not equal the matched division name.
  if (!addr.district) {
    const matchingDistricts = DISTRICTS.filter((dist) =>
      new RegExp(`\\b${dist.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(trimmed)
    );
    const nonDivisionMatch = matchingDistricts.find(
      (d) => !addr.division || d.name.toLowerCase() !== addr.division.toLowerCase()
    );
    const chosenDistrict = nonDivisionMatch ?? matchingDistricts[0];
    if (chosenDistrict) {
      addr.district = chosenDistrict.name;
      if (!addr.division) {
        const matchingDiv = DIVISIONS.find((d) => d.id === chosenDistrict.divisionId);
        if (matchingDiv) addr.division = matchingDiv.name;
      }
    }
  }

  // Match upazila from catalog if not matched
  if (!addr.upazila) {
    if (addr.district) {
      const distItem = DISTRICTS.find((d) => d.name.toLowerCase() === addr.district?.toLowerCase());
      if (distItem) {
        const relevantUpazilas = UPAZILAS.filter((u) => u.districtId === distItem.id);
        for (const upz of relevantUpazilas) {
          const escaped = upz.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const pattern = new RegExp(`(?:^|[\\s,;:/-])${escaped}(?:$|[\\s,;:/-])`, "i");
          if (pattern.test(trimmed)) {
            addr.upazila = upz.name;
            break;
          }
        }
      }
    }
  }

  // Extract pure villageRoad by removing all labeled parts
  let cleanedVillage = trimmed
    .replace(/(?:\bDivision\b)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bDistrict\b|\bZila\b)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bUpazila\b|\bThana\b)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bPost Office\b|\bPO\b|\bPostal Code\b|\bZIP\b)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bVillage\b|\bRoad\b|\bStreet\b|\bHouse\b)\s*:\s*/gi, "")
    .replace(/\bBangladesh\b/gi, "")
    .replace(/,\s*,+/g, ",")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .trim();

  if (addr.division && cleanedVillage.toLowerCase() === addr.division.toLowerCase()) cleanedVillage = "";
  if (addr.district && cleanedVillage.toLowerCase() === addr.district.toLowerCase()) cleanedVillage = "";
  if (addr.upazila && cleanedVillage.toLowerCase() === addr.upazila.toLowerCase()) cleanedVillage = "";

  addr.villageRoad = cleanedVillage;

  return addr;
}
