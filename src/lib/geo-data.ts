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
  bnName: string;
}

export interface DistrictItem {
  id: string;
  divisionId: string;
  name: string;
  bnName: string;
}

export interface UpazilaItem {
  id: string;
  districtId: string;
  name: string;
  bnName?: string;
}

export const DIVISIONS: DivisionItem[] = [
  { id: "dhaka", name: "Dhaka", bnName: "ঢাকা" },
  { id: "chattogram", name: "Chattogram", bnName: "চট্টগ্রাম" },
  { id: "rajshahi", name: "Rajshahi", bnName: "রাজশাহী" },
  { id: "khulna", name: "Khulna", bnName: "খুলনা" },
  { id: "barishal", name: "Barishal", bnName: "বরিশাল" },
  { id: "sylhet", name: "Sylhet", bnName: "সিলেট" },
  { id: "rangpur", name: "Rangpur", bnName: "রংপুর" },
  { id: "mymensingh", name: "Mymensingh", bnName: "ময়মনসিংহ" },
];

export const DISTRICTS: DistrictItem[] = [
  // Dhaka Division
  { id: "dhaka", divisionId: "dhaka", name: "Dhaka", bnName: "ঢাকা" },
  { id: "gazipur", divisionId: "dhaka", name: "Gazipur", bnName: "গাজীপুর" },
  { id: "narayanganj", divisionId: "dhaka", name: "Narayanganj", bnName: "নারায়ণগঞ্জ" },
  { id: "narsingdi", divisionId: "dhaka", name: "Narsingdi", bnName: "নরসিংদী" },
  { id: "tangail", divisionId: "dhaka", name: "Tangail", bnName: "টাঙ্গাইল" },
  { id: "kishoreganj", divisionId: "dhaka", name: "Kishoreganj", bnName: "কিশোরগঞ্জ" },
  { id: "manikganj", divisionId: "dhaka", name: "Manikganj", bnName: "মানিকগঞ্জ" },
  { id: "munshiganj", divisionId: "dhaka", name: "Munshiganj", bnName: "মুন্সীগঞ্জ" },
  { id: "rajbari", divisionId: "dhaka", name: "Rajbari", bnName: "রাজবাড়ী" },
  { id: "madaripur", divisionId: "dhaka", name: "Madaripur", bnName: "মাদারীপুর" },
  { id: "gopalganj", divisionId: "dhaka", name: "Gopalganj", bnName: "গোপালগঞ্জ" },
  { id: "faridpur", divisionId: "dhaka", name: "Faridpur", bnName: "ফরিদপুর" },
  { id: "shariatpur", divisionId: "dhaka", name: "Shariatpur", bnName: "শরীয়তপুর" },

  // Chattogram Division
  { id: "chattogram", divisionId: "chattogram", name: "Chattogram", bnName: "চট্টগ্রাম" },
  { id: "coxsbazar", divisionId: "chattogram", name: "Cox's Bazar", bnName: "কক্সবাজার" },
  { id: "cumilla", divisionId: "chattogram", name: "Cumilla", bnName: "কুমিল্লা" },
  { id: "feni", divisionId: "chattogram", name: "Feni", bnName: "ফেনী" },
  { id: "brahmanbaria", divisionId: "chattogram", name: "Brahmanbaria", bnName: "ব্রাহ্মণবাড়িয়া" },
  { id: "noakhali", divisionId: "chattogram", name: "Noakhali", bnName: "নোয়াখালী" },
  { id: "chandpur", divisionId: "chattogram", name: "Chandpur", bnName: "চাঁদপুর" },
  { id: "lakshmipur", divisionId: "chattogram", name: "Lakshmipur", bnName: "লক্ষ্মীপুর" },
  { id: "rangamati", divisionId: "chattogram", name: "Rangamati", bnName: "রাঙ্গামাটি" },
  { id: "bandarban", divisionId: "chattogram", name: "Bandarban", bnName: "বান্দরবান" },
  { id: "khagrachhari", divisionId: "chattogram", name: "Khagrachhari", bnName: "খাগড়াছড়ি" },

  // Rajshahi Division
  { id: "rajshahi", divisionId: "rajshahi", name: "Rajshahi", bnName: "রাজশাহী" },
  { id: "bogura", divisionId: "rajshahi", name: "Bogura", bnName: "বগুড়া" },
  { id: "pabna", divisionId: "rajshahi", name: "Pabna", bnName: "পাবনা" },
  { id: "sirajganj", divisionId: "rajshahi", name: "Sirajganj", bnName: "সিরাজগঞ্জ" },
  { id: "naogaon", divisionId: "rajshahi", name: "Naogaon", bnName: "নওগাঁ" },
  { id: "natore", divisionId: "rajshahi", name: "Natore", bnName: "নাটোর" },
  { id: "joypurhat", divisionId: "rajshahi", name: "Joypurhat", bnName: "জয়পুরহাট" },
  { id: "chapainawabganj", divisionId: "rajshahi", name: "Chapainawabganj", bnName: "চাঁপাইনবাবগঞ্জ" },

  // Khulna Division
  { id: "khulna", divisionId: "khulna", name: "Khulna", bnName: "খুলনা" },
  { id: "jashore", divisionId: "khulna", name: "Jashore", bnName: "যশোর" },
  { id: "satkhira", divisionId: "khulna", name: "Satkhira", bnName: "সাতক্ষীরা" },
  { id: "bagerhat", divisionId: "khulna", name: "Bagerhat", bnName: "বাগেরহাট" },
  { id: "kushtia", divisionId: "khulna", name: "Kushtia", bnName: "কুষ্টিয়া" },
  { id: "chuadanga", divisionId: "khulna", name: "Chuadanga", bnName: "চুয়াডাঙ্গা" },
  { id: "meherpur", divisionId: "khulna", name: "Meherpur", bnName: "মেহেরপুর" },
  { id: "jhenaidah", divisionId: "khulna", name: "Jhenaidah", bnName: "ঝিনাইদহ" },
  { id: "magura", divisionId: "khulna", name: "Magura", bnName: "মাগুরা" },
  { id: "narail", divisionId: "khulna", name: "Narail", bnName: "নড়াইল" },

  // Barishal Division
  { id: "barishal", divisionId: "barishal", name: "Barishal", bnName: "বরিশাল" },
  { id: "bhola", divisionId: "barishal", name: "Bhola", bnName: "ভোলা" },
  { id: "patuakhali", divisionId: "barishal", name: "Patuakhali", bnName: "পটুয়াখালী" },
  { id: "pirojpur", divisionId: "barishal", name: "Pirojpur", bnName: "পিরোজপুর" },
  { id: "jhalokati", divisionId: "barishal", name: "Jhalokati", bnName: "ঝালকাঠি" },
  { id: "barguna", divisionId: "barishal", name: "Barguna", bnName: "বরগুনা" },

  // Sylhet Division
  { id: "sylhet", divisionId: "sylhet", name: "Sylhet", bnName: "সিলেট" },
  { id: "moulvibazar", divisionId: "sylhet", name: "Moulvibazar", bnName: "মৌলভীবাজার" },
  { id: "habiganj", divisionId: "sylhet", name: "Habiganj", bnName: "হবিগঞ্জ" },
  { id: "sunamganj", divisionId: "sylhet", name: "Sunamganj", bnName: "সুনামগঞ্জ" },

  // Rangpur Division
  { id: "rangpur", divisionId: "rangpur", name: "Rangpur", bnName: "রংপুর" },
  { id: "dinajpur", divisionId: "rangpur", name: "Dinajpur", bnName: "দিনাজপুর" },
  { id: "gaibandha", divisionId: "rangpur", name: "Gaibandha", bnName: "গাইবান্ধা" },
  { id: "kurigram", divisionId: "rangpur", name: "Kurigram", bnName: "কুড়িগ্রাম" },
  { id: "nilphamari", divisionId: "rangpur", name: "Nilphamari", bnName: "নীলফামারী" },
  { id: "panchagarh", divisionId: "rangpur", name: "Panchagarh", bnName: "পঞ্চগড়" },
  { id: "thakurgaon", divisionId: "rangpur", name: "Thakurgaon", bnName: "ঠাকুরগাঁও" },
  { id: "lalmonirhat", divisionId: "rangpur", name: "Lalmonirhat", bnName: "লালমনিরহাট" },

  // Mymensingh Division
  { id: "mymensingh", divisionId: "mymensingh", name: "Mymensingh", bnName: "ময়মনসিংহ" },
  { id: "jamalpur", divisionId: "mymensingh", name: "Jamalpur", bnName: "জামালপুর" },
  { id: "netrokona", divisionId: "mymensingh", name: "Netrokona", bnName: "নেত্রকোণা" },
  { id: "sherpur", divisionId: "mymensingh", name: "Sherpur", bnName: "শেরপুর" },
];

export const UPAZILAS: UpazilaItem[] = [
  // --- Dhaka District ---
  { id: "dhanmondi", districtId: "dhaka", name: "Dhanmondi", bnName: "ধানমন্ডি" },
  { id: "mirpur", districtId: "dhaka", name: "Mirpur", bnName: "মিরপুর" },
  { id: "gulshan", districtId: "dhaka", name: "Gulshan", bnName: "গুলশান" },
  { id: "uttara", districtId: "dhaka", name: "Uttara", bnName: "উত্তরা" },
  { id: "mohammadpur", districtId: "dhaka", name: "Mohammadpur", bnName: "মোহাম্মদপুর" },
  { id: "motijheel", districtId: "dhaka", name: "Motijheel", bnName: "মতিঝিল" },
  { id: "banani", districtId: "dhaka", name: "Banani", bnName: "বনানী" },
  { id: "badda", districtId: "dhaka", name: "Badda", bnName: "বাড্ডা" },
  { id: "khilgaon", districtId: "dhaka", name: "Khilgaon", bnName: "খিলগাঁও" },
  { id: "paltan", districtId: "dhaka", name: "Paltan", bnName: "পল্টন" },
  { id: "ramna", districtId: "dhaka", name: "Ramna", bnName: "রমনা" },
  { id: "shahbagh", districtId: "dhaka", name: "Shahbagh", bnName: "শাহবাগ" },
  { id: "lalbagh", districtId: "dhaka", name: "Lalbagh", bnName: "লালবাগ" },
  { id: "tejgaon", districtId: "dhaka", name: "Tejgaon", bnName: "তেজগাঁও" },
  { id: "jatrabari", districtId: "dhaka", name: "Jatrabari", bnName: "যাত্রাবাড়ী" },
  { id: "demra", districtId: "dhaka", name: "Demra", bnName: "ডেমরা" },
  { id: "sutrapur", districtId: "dhaka", name: "Sutrapur", bnName: "সূত্রাপুর" },
  { id: "kotwali_dhaka", districtId: "dhaka", name: "Kotwali", bnName: "কোতোয়ালী" },
  { id: "hazaribagh", districtId: "dhaka", name: "Hazaribagh", bnName: "হাজারীবাগ" },
  { id: "kamrangirchar", districtId: "dhaka", name: "Kamrangirchar", bnName: "কামরাঙ্গীরচর" },
  { id: "sabujbagh", districtId: "dhaka", name: "Sabujbagh", bnName: "সবুজবাগ" },
  { id: "kafrul", districtId: "dhaka", name: "Kafrul", bnName: "কাফরুল" },
  { id: "cantonment", districtId: "dhaka", name: "Cantonment", bnName: "সেনানিবাস" },
  { id: "pallabi", districtId: "dhaka", name: "Pallabi", bnName: "পল্লবী" },
  { id: "dakshinkhan", districtId: "dhaka", name: "Dakshinkhan", bnName: "দক্ষিণখান" },
  { id: "uttarkhan", districtId: "dhaka", name: "Uttarkhan", bnName: "উত্তরখান" },
  { id: "turag", districtId: "dhaka", name: "Turag", bnName: "তুরাগ" },
  { id: "bhatara", districtId: "dhaka", name: "Bhatara", bnName: "ভাটারা" },
  { id: "rampura", districtId: "dhaka", name: "Rampura", bnName: "রামপুরা" },
  { id: "mugda", districtId: "dhaka", name: "Mugda", bnName: "মুগদা" },
  { id: "rupnagar", districtId: "dhaka", name: "Rupnagar", bnName: "রূপনগর" },
  { id: "khilkhet", districtId: "dhaka", name: "Khilkhet", bnName: "খিলক্ষেত" },
  { id: "kadamtali", districtId: "dhaka", name: "Kadamtali", bnName: "কদমতলী" },
  { id: "gendaria", districtId: "dhaka", name: "Gendaria", bnName: "গেন্ডারিয়া" },
  { id: "wari", districtId: "dhaka", name: "Wari", bnName: "ওয়ারী" },
  { id: "shyampur", districtId: "dhaka", name: "Shyampur", bnName: "শ্যামপুর" },
  { id: "savar", districtId: "dhaka", name: "Savar", bnName: "সাভার" },
  { id: "dhamrai", districtId: "dhaka", name: "Dhamrai", bnName: "ধামরাই" },
  { id: "keraniganj", districtId: "dhaka", name: "Keraniganj", bnName: "কেরানীগঞ্জ" },
  { id: "dohar", districtId: "dhaka", name: "Dohar", bnName: "দোহার" },
  { id: "nawabganj_dhaka", districtId: "dhaka", name: "Nawabganj", bnName: "নবাবগঞ্জ" },

  // --- Gazipur District ---
  { id: "gazipur_sadar", districtId: "gazipur", name: "Gazipur Sadar", bnName: "গাজীপুর সদর" },
  { id: "tongi", districtId: "gazipur", name: "Tongi", bnName: "টঙ্গী" },
  { id: "kaliakair", districtId: "gazipur", name: "Kaliakair", bnName: "কালিয়াকৈর" },
  { id: "kaliganj_gazipur", districtId: "gazipur", name: "Kaliganj", bnName: "কালীগঞ্জ" },
  { id: "kapasia", districtId: "gazipur", name: "Kapasia", bnName: "কাপাসিয়া" },
  { id: "sreepur_gazipur", districtId: "gazipur", name: "Sreepur", bnName: "শ্রীপুর" },

  // --- Narayanganj District ---
  { id: "narayanganj_sadar", districtId: "narayanganj", name: "Narayanganj Sadar", bnName: "নারায়ণগঞ্জ সদর" },
  { id: "bandar", districtId: "narayanganj", name: "Bandar", bnName: "বন্দর" },
  { id: "fatullah", districtId: "narayanganj", name: "Fatullah", bnName: "ফতুল্লা" },
  { id: "siddhirganj", districtId: "narayanganj", name: "Siddhirganj", bnName: "সিদ্ধিরগঞ্জ" },
  { id: "rupganj", districtId: "narayanganj", name: "Rupganj", bnName: "রূপগঞ্জ" },
  { id: "araihazar", districtId: "narayanganj", name: "Araihazar", bnName: "আড়াইহাজার" },
  { id: "sonargaon", districtId: "narayanganj", name: "Sonargaon", bnName: "সোনারগাঁও" },

  // --- Narsingdi District ---
  { id: "narsingdi_sadar", districtId: "narsingdi", name: "Narsingdi Sadar", bnName: "নরসিংদী সদর" },
  { id: "belabo", districtId: "narsingdi", name: "Belabo", bnName: "বেলাবো" },
  { id: "monohardi", districtId: "narsingdi", name: "Monohardi", bnName: "মনোহরদী" },
  { id: "palash", districtId: "narsingdi", name: "Palash", bnName: "পলাশ" },
  { id: "raipura", districtId: "narsingdi", name: "Raipura", bnName: "রায়পুরা" },
  { id: "shibpur", districtId: "narsingdi", name: "Shibpur", bnName: "শিবপুর" },

  // --- Tangail District ---
  { id: "tangail_sadar", districtId: "tangail", name: "Tangail Sadar", bnName: "টাঙ্গাইল সদর" },
  { id: "basail", districtId: "tangail", name: "Basail", bnName: "বাসাইল" },
  { id: "bhuapur", districtId: "tangail", name: "Bhuapur", bnName: "ভুয়াপুর" },
  { id: "delduar", districtId: "tangail", name: "Delduar", bnName: "দেলদুয়ার" },
  { id: "ghatail", districtId: "tangail", name: "Ghatail", bnName: "ঘাটাইল" },
  { id: "gopalpur", districtId: "tangail", name: "Gopalpur", bnName: "গোপালপুর" },
  { id: "kalihati", districtId: "tangail", name: "Kalihati", bnName: "কালিহাতী" },
  { id: "madhupur", districtId: "tangail", name: "Madhupur", bnName: "মধুপুর" },
  { id: "mirzapur", districtId: "tangail", name: "Mirzapur", bnName: "মির্জাপুর" },
  { id: "nagarpur", districtId: "tangail", name: "Nagarpur", bnName: "নাগরপুর" },
  { id: "sakhipur", districtId: "tangail", name: "Sakhipur", bnName: "সখিপুর" },
  { id: "dhanbari", districtId: "tangail", name: "Dhanbari", bnName: "ধনবাড়ী" },

  // --- Kishoreganj District ---
  { id: "kishoreganj_sadar", districtId: "kishoreganj", name: "Kishoreganj Sadar", bnName: "কিশোরগঞ্জ সদর" },
  { id: "austagram", districtId: "kishoreganj", name: "Austagram", bnName: "অষ্টগ্রাম" },
  { id: "bajitpur", districtId: "kishoreganj", name: "Bajitpur", bnName: "বাজিতপুর" },
  { id: "bhairab", districtId: "kishoreganj", name: "Bhairab", bnName: "ভৈরব" },
  { id: "hossainpur", districtId: "kishoreganj", name: "Hossainpur", bnName: "হোসেনপুর" },
  { id: "itna", districtId: "kishoreganj", name: "Itna", bnName: "ইটনা" },
  { id: "karimganj", districtId: "kishoreganj", name: "Karimganj", bnName: "করিমগঞ্জ" },
  { id: "katiadi", districtId: "kishoreganj", name: "Katiadi", bnName: "কটিয়াদী" },
  { id: "kuliarchar", districtId: "kishoreganj", name: "Kuliarchar", bnName: "কুলিয়ারচর" },
  { id: "mithamain", districtId: "kishoreganj", name: "Mithamain", bnName: "মিঠামইন" },
  { id: "nikli", districtId: "kishoreganj", name: "Nikli", bnName: "নিকলী" },
  { id: "pakundia", districtId: "kishoreganj", name: "Pakundia", bnName: "পাকুন্দিয়া" },
  { id: "tarail", districtId: "kishoreganj", name: "Tarail", bnName: "তাড়াইল" },

  // --- Manikganj District ---
  { id: "manikganj_sadar", districtId: "manikganj", name: "Manikganj Sadar", bnName: "মানিকগঞ্জ সদর" },
  { id: "singair", districtId: "manikganj", name: "Singair", bnName: "সিংগাইর" },
  { id: "shivalaya", districtId: "manikganj", name: "Shivalaya", bnName: "শিবালয়" },
  { id: "saturia", districtId: "manikganj", name: "Saturia", bnName: "সাটুরিয়া" },
  { id: "harirampur", districtId: "manikganj", name: "Harirampur", bnName: "হরিরামপুর" },
  { id: "ghior", districtId: "manikganj", name: "Ghior", bnName: "ঘিওর" },
  { id: "daulatpur_manikganj", districtId: "manikganj", name: "Daulatpur", bnName: "দৌলতপুর" },

  // --- Munshiganj District ---
  { id: "munshiganj_sadar", districtId: "munshiganj", name: "Munshiganj Sadar", bnName: "মুন্সীগঞ্জ সদর" },
  { id: "gazaria", districtId: "munshiganj", name: "Gazaria", bnName: "গজারিয়া" },
  { id: "lohajang", districtId: "munshiganj", name: "Lohajang", bnName: "লৌহজং" },
  { id: "serajdikhan", districtId: "munshiganj", name: "Sirajdikhan", bnName: "সিরাজদিখান" },
  { id: "sreenagar", districtId: "munshiganj", name: "Sreenagar", bnName: "শ্রীনগর" },
  { id: "tongibari", districtId: "munshiganj", name: "Tongibari", bnName: "টঙ্গীবাড়ী" },

  // --- Faridpur, Rajbari, Madaripur, Gopalganj, Shariatpur ---
  { id: "faridpur_sadar", districtId: "faridpur", name: "Faridpur Sadar", bnName: "ফরিদপুর সদর" },
  { id: "boalmari", districtId: "faridpur", name: "Boalmari", bnName: "বোয়ালমারী" },
  { id: "alfadanga", districtId: "faridpur", name: "Alfadanga", bnName: "আলফাডাঙ্গা" },
  { id: "madhukhali", districtId: "faridpur", name: "Madhukhali", bnName: "মধুখালী" },
  { id: "bhanga", districtId: "faridpur", name: "Bhanga", bnName: "ভাঙ্গা" },
  { id: "nagarkanda", districtId: "faridpur", name: "Nagarkanda", bnName: "নগরকান্দা" },
  { id: "charbhadrasan", districtId: "faridpur", name: "Charbhadrasan", bnName: "চরভদ্রাসন" },
  { id: "sadarpur", districtId: "faridpur", name: "Sadarpur", bnName: "সদরপুর" },
  { id: "saltha", districtId: "faridpur", name: "Saltha", bnName: "সালথা" },

  { id: "rajbari_sadar", districtId: "rajbari", name: "Rajbari Sadar", bnName: "রাজবাড়ী সদর" },
  { id: "goalanda", districtId: "rajbari", name: "Goalanda", bnName: "গোয়ালন্দ" },
  { id: "pangsha", districtId: "rajbari", name: "Pangsha", bnName: "পাংশা" },
  { id: "baliakandi", districtId: "rajbari", name: "Baliakandi", bnName: "বালিয়াকান্দি" },
  { id: "kalukhali", districtId: "rajbari", name: "Kalukhali", bnName: "কালুখালী" },

  { id: "madaripur_sadar", districtId: "madaripur", name: "Madaripur Sadar", bnName: "মাদারীপুর সদর" },
  { id: "shibchar", districtId: "madaripur", name: "Shibchar", bnName: "শিবচর" },
  { id: "kalkini", districtId: "madaripur", name: "Kalkini", bnName: "কালকিনি" },
  { id: "rajoir", districtId: "madaripur", name: "Rajoir", bnName: "রাজৈর" },

  { id: "gopalganj_sadar", districtId: "gopalganj", name: "Gopalganj Sadar", bnName: "গোপালগঞ্জ সদর" },
  { id: "kashiani", districtId: "gopalganj", name: "Kashiani", bnName: "কাশিয়ানী" },
  { id: "kotalipara", districtId: "gopalganj", name: "Kotalipara", bnName: "কোটালীপাড়া" },
  { id: "muksudpur", districtId: "gopalganj", name: "Muksudpur", bnName: "মুকসুদপুর" },
  { id: "tungipara", districtId: "gopalganj", name: "Tungipara", bnName: "টুঙ্গিপাড়া" },

  { id: "shariatpur_sadar", districtId: "shariatpur", name: "Shariatpur Sadar", bnName: "শরীয়তপুর সদর" },
  { id: "damudya", districtId: "shariatpur", name: "Damudya", bnName: "ডামুড্যা" },
  { id: "naria", districtId: "shariatpur", name: "Naria", bnName: "নড়িয়া" },
  { id: "janjira", districtId: "shariatpur", name: "Janjira", bnName: "জাজিরা" },
  { id: "bhedarganj", districtId: "shariatpur", name: "Bhedarganj", bnName: "ভেদরগঞ্জ" },
  { id: "gosairhat", districtId: "shariatpur", name: "Gosairhat", bnName: "গোসাইরহাট" },

  // --- Chattogram District ---
  { id: "kotwali_ctg", districtId: "chattogram", name: "Kotwali", bnName: "কোতোয়ালী" },
  { id: "panchlaish", districtId: "chattogram", name: "Panchlaish", bnName: "পাঁচলাইশ" },
  { id: "pahartali", districtId: "chattogram", name: "Pahartali", bnName: "পাহাড়তলী" },
  { id: "chandgaon", districtId: "chattogram", name: "Chandgaon", bnName: "চাঁদগাঁও" },
  { id: "double_mooring", districtId: "chattogram", name: "Double Mooring", bnName: "ডবলমুরিং" },
  { id: "halishahar", districtId: "chattogram", name: "Halishahar", bnName: "হালিশহর" },
  { id: "patenga", districtId: "chattogram", name: "Patenga", bnName: "পতেঙ্গা" },
  { id: "bayazid", districtId: "chattogram", name: "Bayazid Bostami", bnName: "বায়োজিদ বোস্তামী" },
  { id: "khulshi", districtId: "chattogram", name: "Khulshi", bnName: "খুলশী" },
  { id: "bakalia", districtId: "chattogram", name: "Bakalia", bnName: "বাকলিয়া" },
  { id: "karnaphuli", districtId: "chattogram", name: "Karnaphuli", bnName: "কর্ণফুলী" },
  { id: "anwara", districtId: "chattogram", name: "Anwara", bnName: "আনোয়ারা" },
  { id: "banshkhali", districtId: "chattogram", name: "Banshkhali", bnName: "বাঁশখালী" },
  { id: "boalkhali", districtId: "chattogram", name: "Boalkhali", bnName: "বোয়ালখালী" },
  { id: "chandanaish", districtId: "chattogram", name: "Chandanaish", bnName: "চন্দনাইশ" },
  { id: "fatikchhari", districtId: "chattogram", name: "Fatikchhari", bnName: "ফটিকছড়ি" },
  { id: "hathazari", districtId: "chattogram", name: "Hathazari", bnName: "হাটহাজারী" },
  { id: "lohagara", districtId: "chattogram", name: "Lohagara", bnName: "লোহাগাড়া" },
  { id: "mirsharai", districtId: "chattogram", name: "Mirsharai", bnName: "মীরসরাই" },
  { id: "patiya", districtId: "chattogram", name: "Patiya", bnName: "পটিয়া" },
  { id: "ragunia", districtId: "chattogram", name: "Rangunia", bnName: "রাঙ্গুনিয়া" },
  { id: "raozan", districtId: "chattogram", name: "Raozan", bnName: "রাউজান" },
  { id: "sandwip", districtId: "chattogram", name: "Sandwip", bnName: "সন্দ্বীপ" },
  { id: "satkania", districtId: "chattogram", name: "Satkania", bnName: "সাতকানিয়া" },
  { id: "sitakunda", districtId: "chattogram", name: "Sitakunda", bnName: "সীতাকুণ্ড" },

  // --- Cumilla District ---
  { id: "cumilla_adarsha_sadar", districtId: "cumilla", name: "Cumilla Adarsha Sadar", bnName: "কুমিল্লা আদর্শ সদর" },
  { id: "cumilla_sadar_dakshin", districtId: "cumilla", name: "Cumilla Sadar Dakshin", bnName: "কুমিল্লা সদর দক্ষিণ" },
  { id: "daudkandi", districtId: "cumilla", name: "Daudkandi", bnName: "দাউদকান্দি" },
  { id: "chandina", districtId: "cumilla", name: "Chandina", bnName: "চান্দিনা" },
  { id: "debidwar", districtId: "cumilla", name: "Debidwar", bnName: "দেবিদ্বার" },
  { id: "homna", districtId: "cumilla", name: "Homna", bnName: "হোমনা" },
  { id: "muradnagar", districtId: "cumilla", name: "Muradnagar", bnName: "মুরাদনগর" },
  { id: "burichang", districtId: "cumilla", name: "Burichang", bnName: "বুড়িচং" },
  { id: "brahmanpara", districtId: "cumilla", name: "Brahmanpara", bnName: "ব্রাহ্মণপাড়া" },
  { id: "chauddagram", districtId: "cumilla", name: "Chauddagram", bnName: "চৌদ্দগ্রাম" },
  { id: "laksam", districtId: "cumilla", name: "Laksam", bnName: "লাকসাম" },
  { id: "barura", districtId: "cumilla", name: "Barura", bnName: "বরুড়া" },
  { id: "nangalkot", districtId: "cumilla", name: "Nangalkot", bnName: "নাঙ্গলকোট" },
  { id: "meghna", districtId: "cumilla", name: "Meghna", bnName: "মেঘনা" },
  { id: "titas", districtId: "cumilla", name: "Titas", bnName: "তিতাস" },
  { id: "monohargonj", districtId: "cumilla", name: "Monohargonj", bnName: "মনোহরগঞ্জ" },
  { id: "lalmai", districtId: "cumilla", name: "Lalmai", bnName: "লালমাই" },

  // --- Cox's Bazar, Feni, Brahmanbaria, Noakhali, Chandpur, Lakshmipur ---
  { id: "coxsbazar_sadar", districtId: "coxsbazar", name: "Cox's Bazar Sadar", bnName: "কক্সবাজার সদর" },
  { id: "chakaria", districtId: "coxsbazar", name: "Chakaria", bnName: "চকোরিয়া" },
  { id: "kutubdia", districtId: "coxsbazar", name: "Kutubdia", bnName: "কুতুবদিয়া" },
  { id: "maheshkhali", districtId: "coxsbazar", name: "Maheshkhali", bnName: "মহেশখালী" },
  { id: "ramu", districtId: "coxsbazar", name: "Ramu", bnName: "রামু" },
  { id: "teknaf", districtId: "coxsbazar", name: "Teknaf", bnName: "টেকনাফ" },
  { id: "ukhiya", districtId: "coxsbazar", name: "Ukhiya", bnName: "উখিয়া" },
  { id: "pekua", districtId: "coxsbazar", name: "Pekua", bnName: "পেকুয়া" },

  { id: "feni_sadar", districtId: "feni", name: "Feni Sadar", bnName: "ফেনী সদর" },
  { id: "chhagalnaiya", districtId: "feni", name: "Chhagalnaiya", bnName: "ছাগলনাইয়া" },
  { id: "daganbhuiyan", districtId: "feni", name: "Daganbhuiyan", bnName: "দাগনভূঞা" },
  { id: "parshuram", districtId: "feni", name: "Parshuram", bnName: "পরশুরাম" },
  { id: "fulgazi", districtId: "feni", name: "Fulgazi", bnName: "ফুলগাজী" },
  { id: "sonagazi", districtId: "feni", name: "Sonagazi", bnName: "সোনাগাজী" },

  { id: "brahmanbaria_sadar", districtId: "brahmanbaria", name: "Brahmanbaria Sadar", bnName: "ব্রাহ্মণবাড়িয়া সদর" },
  { id: "ashuganj", districtId: "brahmanbaria", name: "Ashuganj", bnName: "আশুগঞ্জ" },
  { id: "nasirnagar", districtId: "brahmanbaria", name: "Nasirnagar", bnName: "নাসিরনগর" },
  { id: "nabinagar", districtId: "brahmanbaria", name: "Nabinagar", bnName: "নবীনগর" },
  { id: "sarail", districtId: "brahmanbaria", name: "Sarail", bnName: "সরাইল" },
  { id: "kasba", districtId: "brahmanbaria", name: "Kasba", bnName: "কসবা" },
  { id: "akhashra", districtId: "brahmanbaria", name: "Akhaura", bnName: "আখাউড়া" },
  { id: "bancharampur", districtId: "brahmanbaria", name: "Bancharampur", bnName: "বাঞ্ছারামপুর" },
  { id: "bijoynagar", districtId: "brahmanbaria", name: "Bijoynagar", bnName: "বিজয়নগর" },

  { id: "noakhali_sadar", districtId: "noakhali", name: "Noakhali Sadar (Sudharam)", bnName: "নোয়াখালী সদর" },
  { id: "begumganj", districtId: "noakhali", name: "Begumganj", bnName: "বেগমগঞ্জ" },
  { id: "chatkhil", districtId: "noakhali", name: "Chatkhil", bnName: "চাটখিল" },
  { id: "companiganj_noakhali", districtId: "noakhali", name: "Companiganj", bnName: "কোম্পানীগঞ্জ" },
  { id: "hatiya", districtId: "noakhali", name: "Hatiya", bnName: "হাতিয়া" },
  { id: "senbagh", districtId: "noakhali", name: "Senbagh", bnName: "সেনবাগ" },
  { id: "sonaimuri", districtId: "noakhali", name: "Sonaimuri", bnName: "সোনাইমুড়ী" },
  { id: "subarnachar", districtId: "noakhali", name: "Subarnachar", bnName: "সুবর্ণচর" },
  { id: "kabirhat", districtId: "noakhali", name: "Kabirhat", bnName: "কবিরহাট" },

  { id: "chandpur_sadar", districtId: "chandpur", name: "Chandpur Sadar", bnName: "চাঁদপুর সদর" },
  { id: "faridganj", districtId: "chandpur", name: "Faridganj", bnName: "ফরিদগঞ্জ" },
  { id: "haimchar", districtId: "chandpur", name: "Haimchar", bnName: "হাইমচর" },
  { id: "haziganj", districtId: "chandpur", name: "Haziganj", bnName: "হাজীগঞ্জ" },
  { id: "kachua_chandpur", districtId: "chandpur", name: "Kachua", bnName: "কচুয়া" },
  { id: "matlab_dakshin", districtId: "chandpur", name: "Matlab Dakshin", bnName: "মতলব দক্ষিণ" },
  { id: "matlab_uttar", districtId: "chandpur", name: "Matlab Uttar", bnName: "মতলব উত্তর" },
  { id: "shahrasti", districtId: "chandpur", name: "Shahrasti", bnName: "শাহরাস্তি" },

  { id: "lakshmipur_sadar", districtId: "lakshmipur", name: "Lakshmipur Sadar", bnName: "লক্ষ্মীপুর সদর" },
  { id: "raipur", districtId: "lakshmipur", name: "Raipur", bnName: "রায়পুর" },
  { id: "ramganj", districtId: "lakshmipur", name: "Ramganj", bnName: "রামগঞ্জ" },
  { id: "ramgati", districtId: "lakshmipur", name: "Ramgati", bnName: "রামগতি" },
  { id: "kamalnagar", districtId: "lakshmipur", name: "Kamalnagar", bnName: "কমলনগর" },

  // --- Hill Tracts ---
  { id: "rangamati_sadar", districtId: "rangamati", name: "Rangamati Sadar", bnName: "রাঙ্গামাটি সদর" },
  { id: "kaptai", districtId: "rangamati", name: "Kaptai", bnName: "কাপ্তাই" },
  { id: "baghaichhari", districtId: "rangamati", name: "Baghaichhari", bnName: "বাঘাইছড়ি" },
  { id: "bandarban_sadar", districtId: "bandarban", name: "Bandarban Sadar", bnName: "বান্দরবান সদর" },
  { id: "lama", districtId: "bandarban", name: "Lama", bnName: "লামা" },
  { id: "khagrachhari_sadar", districtId: "khagrachhari", name: "Khagrachhari Sadar", bnName: "খাগড়াছড়ি সদর" },
  { id: "dighinala", districtId: "khagrachhari", name: "Dighinala", bnName: "দীঘিনালা" },

  // --- Rajshahi, Bogura, Pabna, Sirajganj, etc. ---
  { id: "boalia", districtId: "rajshahi", name: "Boalia", bnName: "বোয়ালিয়া" },
  { id: "rajpara", districtId: "rajshahi", name: "Rajpara", bnName: "রাজপাড়া" },
  { id: "motihar", districtId: "rajshahi", name: "Motihar", bnName: "মতিহার" },
  { id: "shah_makhdum", districtId: "rajshahi", name: "Shah Makhdum", bnName: "শাহ মখদুম" },
  { id: "paba", districtId: "rajshahi", name: "Paba", bnName: "পবা" },
  { id: "bagha", districtId: "rajshahi", name: "Bagha", bnName: "বাঘা" },
  { id: "bagmara", districtId: "rajshahi", name: "Bagmara", bnName: "বাগমারা" },
  { id: "charghat", districtId: "rajshahi", name: "Charghat", bnName: "চারঘাট" },
  { id: "durgapur_rajshahi", districtId: "rajshahi", name: "Durgapur", bnName: "দুর্গাপুর" },
  { id: "godagari", districtId: "rajshahi", name: "Godagari", bnName: "গোদাগাড়ী" },
  { id: "mohanpur", districtId: "rajshahi", name: "Mohanpur", bnName: "মোহনপুর" },
  { id: "puthia", districtId: "rajshahi", name: "Puthia", bnName: "পুঠিয়া" },
  { id: "tanore", districtId: "rajshahi", name: "Tanore", bnName: "তানোর" },

  { id: "bogura_sadar", districtId: "bogura", name: "Bogura Sadar", bnName: "বগুড়া সদর" },
  { id: "adamdighi", districtId: "bogura", name: "Adamdighi", bnName: "আদমদিঘী" },
  { id: "dhunat", districtId: "bogura", name: "Dhunat", bnName: "ধুনট" },
  { id: "dhupchanchia", districtId: "bogura", name: "Dhupchanchia", bnName: "দুপচাঁচিয়া" },
  { id: "gabtali", districtId: "bogura", name: "Gabtali", bnName: "গাবতলী" },
  { id: "kahaloo", districtId: "bogura", name: "Kahaloo", bnName: "কাহালু" },
  { id: "nandigram", districtId: "bogura", name: "Nandigram", bnName: "নন্দীগ্রাম" },
  { id: "sariakandi", districtId: "bogura", name: "Sariakandi", bnName: "সারিয়াকান্দি" },
  { id: "shajahanpur", districtId: "bogura", name: "Shajahanpur", bnName: "শাজাহানপুর" },
  { id: "sherpur_bogura", districtId: "bogura", name: "Sherpur", bnName: "শেরপুর" },
  { id: "shibganj_bogura", districtId: "bogura", name: "Shibganj", bnName: "শিবগঞ্জ" },
  { id: "sonatala", districtId: "bogura", name: "Sonatala", bnName: "সোনাতলা" },

  { id: "pabna_sadar", districtId: "pabna", name: "Pabna Sadar", bnName: "পাবনা সদর" },
  { id: "atgharia", districtId: "pabna", name: "Atgharia", bnName: "আটঘরিয়া" },
  { id: "bera", districtId: "pabna", name: "Bera", bnName: "বেড়া" },
  { id: "bhangura", districtId: "pabna", name: "Bhangura", bnName: "ভাঙ্গুড়া" },
  { id: "chatmohar", districtId: "pabna", name: "Chatmohar", bnName: "চাটমোহর" },
  { id: "faridpur_pabna", districtId: "pabna", name: "Faridpur", bnName: "ফরিদপুর" },
  { id: "ishwardi", districtId: "pabna", name: "Ishwardi", bnName: "ঈশ্বরদী" },
  { id: "santhia", districtId: "pabna", name: "Santhia", bnName: "সাঁথিয়া" },
  { id: "sujanagar", districtId: "pabna", name: "Sujanagar", bnName: "সুজানগর" },

  { id: "sirajganj_sadar", districtId: "sirajganj", name: "Sirajganj Sadar", bnName: "সিরাজগঞ্জ সদর" },
  { id: "belkuchi", districtId: "sirajganj", name: "Belkuchi", bnName: "বেলকুচি" },
  { id: "chauhali", districtId: "sirajganj", name: "Chauhali", bnName: "চৌহালী" },
  { id: "kamarkhanda", districtId: "sirajganj", name: "Kamarkhanda", bnName: "কামারখন্দ" },
  { id: "kazipur", districtId: "sirajganj", name: "Kazipur", bnName: "কাজীপুর" },
  { id: "royganj", districtId: "sirajganj", name: "Royganj", bnName: "রায়গঞ্জ" },
  { id: "shahjadpur", districtId: "sirajganj", name: "Shahjadpur", bnName: "শাহজাদপুর" },
  { id: "tarash", districtId: "sirajganj", name: "Tarash", bnName: "তাড়াশ" },
  { id: "ullapara", districtId: "sirajganj", name: "Ullapara", bnName: "উল্লাপাড়া" },

  { id: "naogaon_sadar", districtId: "naogaon", name: "Naogaon Sadar", bnName: "নওগাঁ সদর" },
  { id: "natore_sadar", districtId: "natore", name: "Natore Sadar", bnName: "নাটোর সদর" },
  { id: "joypurhat_sadar", districtId: "joypurhat", name: "Joypurhat Sadar", bnName: "জয়পুরহাট সদর" },
  { id: "chapainawabganj_sadar", districtId: "chapainawabganj", name: "Chapainawabganj Sadar", bnName: "চাঁপাইনবাবগঞ্জ সদর" },

  // --- Khulna, Jashore, Satkhira, Kushtia, etc. ---
  { id: "khulna_sadar", districtId: "khulna", name: "Khulna Sadar", bnName: "খুলনা সদর" },
  { id: "sonadanga", districtId: "khulna", name: "Sonadanga", bnName: "সোনাডাঙ্গা" },
  { id: "khalishpur", districtId: "khulna", name: "Khalishpur", bnName: "খালিশপুর" },
  { id: "daulatpur_khulna", districtId: "khulna", name: "Daulatpur", bnName: "দৌলতপুর" },
  { id: "dumuria", districtId: "khulna", name: "Dumuria", bnName: "ডুমুরিয়া" },
  { id: "batiaghata", districtId: "khulna", name: "Batiaghata", bnName: "বটিয়াঘাটা" },
  { id: "paikgachha", districtId: "khulna", name: "Paikgachha", bnName: "পাইকগাছা" },
  { id: "koyra", districtId: "khulna", name: "Koyra", bnName: "কয়রা" },
  { id: "rupsha", districtId: "khulna", name: "Rupsha", bnName: "রূপসা" },

  { id: "jashore_sadar", districtId: "jashore", name: "Jashore Sadar", bnName: "যশোর সদর" },
  { id: "abhaynagar", districtId: "jashore", name: "Abhaynagar", bnName: "অভয়নগর" },
  { id: "bagherpara", districtId: "jashore", name: "Bagherpara", bnName: "বাঘারপাড়া" },
  { id: "chowgacha", districtId: "jashore", name: "Chowgacha", bnName: "চৌগাছা" },
  { id: "jhikargachha", districtId: "jashore", name: "Jhikargachha", bnName: "ঝিকরগাছা" },
  { id: "keshabpur", districtId: "jashore", name: "Keshabpur", bnName: "কেশবপুর" },
  { id: "manirampur", districtId: "jashore", name: "Manirampur", bnName: "মণিরামপুর" },
  { id: "sharsha", districtId: "jashore", name: "Sharsha", bnName: "শার্শা" },

  { id: "satkhira_sadar", districtId: "satkhira", name: "Satkhira Sadar", bnName: "সাতক্ষীরা সদর" },
  { id: "assasuni", districtId: "satkhira", name: "Assasuni", bnName: "আশাশুনি" },
  { id: "debhatta", districtId: "satkhira", name: "Debhatta", bnName: "দেবহাটা" },
  { id: "kalaroa", districtId: "satkhira", name: "Kalaroa", bnName: "কলারোয়া" },
  { id: "kaliganj_satkhira", districtId: "satkhira", name: "Kaliganj", bnName: "কালীগঞ্জ" },
  { id: "shyamnagar", districtId: "satkhira", name: "Shyamnagar", bnName: "শ্যামনগর" },
  { id: "tala", districtId: "satkhira", name: "Tala", bnName: "তালা" },

  { id: "kushtia_sadar", districtId: "kushtia", name: "Kushtia Sadar", bnName: "কুষ্টিয়া সদর" },
  { id: "kumarkhali", districtId: "kushtia", name: "Kumarkhali", bnName: "কুমারখালী" },
  { id: "daulatpur_kushtia", districtId: "kushtia", name: "Daulatpur", bnName: "দৌলতপুর" },
  { id: "bheramara", districtId: "kushtia", name: "Bheramara", bnName: "ভেড়ামারা" },
  { id: "mirpur_kushtia", districtId: "kushtia", name: "Mirpur", bnName: "মিরপুর" },
  { id: "khoksa", districtId: "kushtia", name: "Khoksa", bnName: "খোকসা" },

  { id: "bagerhat_sadar", districtId: "bagerhat", name: "Bagerhat Sadar", bnName: "বাগেরহাট সদর" },
  { id: "chuadanga_sadar", districtId: "chuadanga", name: "Chuadanga Sadar", bnName: "চুয়াডাঙ্গা সদর" },
  { id: "meherpur_sadar", districtId: "meherpur", name: "Meherpur Sadar", bnName: "মেহেরপুর সদর" },
  { id: "jhenaidah_sadar", districtId: "jhenaidah", name: "Jhenaidah Sadar", bnName: "ঝিনাইদহ সদর" },
  { id: "magura_sadar", districtId: "magura", name: "Magura Sadar", bnName: "মাগুরা সদর" },
  { id: "narail_sadar", districtId: "narail", name: "Narail Sadar", bnName: "নড়াইল সদর" },

  // --- Barishal, Bhola, Patuakhali, Pirojpur, etc. ---
  { id: "barishal_sadar", districtId: "barishal", name: "Barishal Sadar (Kotwali)", bnName: "বরিশাল সদর" },
  { id: "bakerganj", districtId: "barishal", name: "Bakerganj", bnName: "বাকেরগঞ্জ" },
  { id: "babuganj", districtId: "barishal", name: "Babuganj", bnName: "বাবুগঞ্জ" },
  { id: "wazirpur", districtId: "barishal", name: "Wazirpur", bnName: "উজিরপুর" },
  { id: "banaripara", districtId: "barishal", name: "Banaripara", bnName: "বানারীপাড়া" },
  { id: "gournadi", districtId: "barishal", name: "Gournadi", bnName: "গৌরনদী" },
  { id: "agailjhara", districtId: "barishal", name: "Agailjhara", bnName: "আগৈলঝাড়া" },
  { id: "mehendiganj", districtId: "barishal", name: "Mehendiganj", bnName: "মেহেন্দিগঞ্জ" },
  { id: "muladi", districtId: "barishal", name: "Muladi", bnName: "মুলাদী" },
  { id: "hizla", districtId: "barishal", name: "Hizla", bnName: "হিজলা" },

  { id: "bhola_sadar", districtId: "bhola", name: "Bhola Sadar", bnName: "ভোলা সদর" },
  { id: "burhanuddin", districtId: "bhola", name: "Burhanuddin", bnName: "বোরহানউদ্দিন" },
  { id: "char_fasson", districtId: "bhola", name: "Char Fasson", bnName: "চরফ্যাশন" },
  { id: "daulatkhan", districtId: "bhola", name: "Daulatkhan", bnName: "দৌলতখান" },
  { id: "lalmohan", districtId: "bhola", name: "Lalmohan", bnName: "লালমোহন" },
  { id: "manpura", districtId: "bhola", name: "Manpura", bnName: "মনপুরা" },
  { id: "tazumuddin", districtId: "bhola", name: "Tazumuddin", bnName: "তজুমদ্দিন" },

  { id: "patuakhali_sadar", districtId: "patuakhali", name: "Patuakhali Sadar", bnName: "পটুয়াখালী সদর" },
  { id: "bauphal", districtId: "patuakhali", name: "Bauphal", bnName: "বাউফল" },
  { id: "dashmina", districtId: "patuakhali", name: "Dashmina", bnName: "দশমিনা" },
  { id: "galachipa", districtId: "patuakhali", name: "Galachipa", bnName: "গলাচিপা" },
  { id: "kalapara", districtId: "patuakhali", name: "Kalapara", bnName: "কলাপাড়া" },
  { id: "mirzaganj", districtId: "patuakhali", name: "Mirzaganj", bnName: "মির্জাগঞ্জ" },

  { id: "pirojpur_sadar", districtId: "pirojpur", name: "Pirojpur Sadar", bnName: "পিরোজপুর সদর" },
  { id: "bhandaria", districtId: "pirojpur", name: "Bhandaria", bnName: "ভাণ্ডারিয়া" },
  { id: "mathbaria", districtId: "pirojpur", name: "Mathbaria", bnName: "মঠবাড়িয়া" },
  { id: "nesarabad", districtId: "pirojpur", name: "Nesarabad (Swarupkati)", bnName: "নেছারাবাদ" },

  { id: "jhalokati_sadar", districtId: "jhalokati", name: "Jhalokati Sadar", bnName: "ঝালকাঠি সদর" },
  { id: "nalchity", districtId: "jhalokati", name: "Nalchity", bnName: "নলছিটি" },
  { id: "rajapur", districtId: "jhalokati", name: "Rajapur", bnName: "রাজাপুর" },

  { id: "barguna_sadar", districtId: "barguna", name: "Barguna Sadar", bnName: "বরগুনা সদর" },
  { id: "amtali", districtId: "barguna", name: "Amtali", bnName: "আমতলী" },
  { id: "patharghata", districtId: "barguna", name: "Patharghata", bnName: "পাথরঘাটা" },

  // --- Sylhet, Moulvibazar, Habiganj, Sunamganj ---
  { id: "sylhet_sadar", districtId: "sylhet", name: "Sylhet Sadar", bnName: "সিলেট সদর" },
  { id: "beanibazar", districtId: "sylhet", name: "Beanibazar", bnName: "বিয়ানীবাজার" },
  { id: "bishwanath", districtId: "sylhet", name: "Bishwanath", bnName: "বিশ্বনাথ" },
  { id: "dakshin_surma", districtId: "sylhet", name: "Dakshin Surma", bnName: "দক্ষিণ সুরমা" },
  { id: "fenchuganj", districtId: "sylhet", name: "Fenchuganj", bnName: "ফেঞ্চুগঞ্জ" },
  { id: "golapganj", districtId: "sylhet", name: "Golapganj", bnName: "গোলাপগঞ্জ" },
  { id: "gowainghat", districtId: "sylhet", name: "Gowainghat", bnName: "গোয়াইনঘাট" },
  { id: "jaintiapur", districtId: "sylhet", name: "Jaintiapur", bnName: "জৈন্তাপুর" },
  { id: "kanaighat", districtId: "sylhet", name: "Kanaighat", bnName: "কানাইঘাট" },
  { id: "osmani_nagar", districtId: "sylhet", name: "Osmani Nagar", bnName: "ওসমানী নগর" },
  { id: "zakiganj", districtId: "sylhet", name: "Zakiganj", bnName: "জকিগঞ্জ" },

  { id: "moulvibazar_sadar", districtId: "moulvibazar", name: "Moulvibazar Sadar", bnName: "মৌলভীবাজার সদর" },
  { id: "sreemangal", districtId: "moulvibazar", name: "Sreemangal", bnName: "শ্রীমঙ্গল" },
  { id: "kamalganj", districtId: "moulvibazar", name: "Kamalganj", bnName: "কমলগঞ্জ" },
  { id: "kulaura", districtId: "moulvibazar", name: "Kulaura", bnName: "কুলাউড়া" },
  { id: "barlekha", districtId: "moulvibazar", name: "Barlekha", bnName: "বড়লেখা" },
  { id: "juri", districtId: "moulvibazar", name: "Juri", bnName: "জুড়ী" },
  { id: "rajanagar", districtId: "moulvibazar", name: "Rajnagar", bnName: "রাজনগর" },

  { id: "habiganj_sadar", districtId: "habiganj", name: "Habiganj Sadar", bnName: "হবিগঞ্জ সদর" },
  { id: "bahubal", districtId: "habiganj", name: "Bahubal", bnName: "বাহুবল" },
  { id: "chunarughat", districtId: "habiganj", name: "Chunarughat", bnName: "চুনারুঘাট" },
  { id: "madhabpur", districtId: "habiganj", name: "Madhabpur", bnName: "মাধবপুর" },
  { id: "nabiganj", districtId: "habiganj", name: "Nabiganj", bnName: "নবীগঞ্জ" },

  { id: "sunamganj_sadar", districtId: "sunamganj", name: "Sunamganj Sadar", bnName: "সুনামগঞ্জ সদর" },
  { id: "chhatak", districtId: "sunamganj", name: "Chhatak", bnName: "ছাতক" },
  { id: "jagannathpur", districtId: "sunamganj", name: "Jagannathpur", bnName: "জগন্নাথপুর" },
  { id: "tahirpur", districtId: "sunamganj", name: "Tahirpur", bnName: "তাহিরপুর" },

  // --- Rangpur, Dinajpur, Kurigram, Gaibandha, etc. ---
  { id: "rangpur_sadar", districtId: "rangpur", name: "Rangpur Sadar", bnName: "রংপুর সদর" },
  { id: "badarganj", districtId: "rangpur", name: "Badarganj", bnName: "বদরগঞ্জ" },
  { id: "gangachhara", districtId: "rangpur", name: "Gangachhara", bnName: "গংগাচড়া" },
  { id: "kaunia", districtId: "rangpur", name: "Kaunia", bnName: "কাউনিয়া" },
  { id: "mithapukur", districtId: "rangpur", name: "Mithapukur", bnName: "মিঠাপুকুর" },
  { id: "pirgachha", districtId: "rangpur", name: "Pirgachha", bnName: "পীরগাছা" },
  { id: "pirganj_rangpur", districtId: "rangpur", name: "Pirganj", bnName: "পীরগঞ্জ" },
  { id: "taraganj", districtId: "rangpur", name: "Taraganj", bnName: "তারাগঞ্জ" },

  { id: "dinajpur_sadar", districtId: "dinajpur", name: "Dinajpur Sadar", bnName: "দিনাজপুর সদর" },
  { id: "birganj", districtId: "dinajpur", name: "Birganj", bnName: "বীরগঞ্জ" },
  { id: "biral", districtId: "dinajpur", name: "Biral", bnName: "বিরল" },
  { id: "fulbari_dinajpur", districtId: "dinajpur", name: "Fulbari", bnName: "ফুলবাড়ী" },
  { id: "parbatipur", districtId: "dinajpur", name: "Parbatipur", bnName: "পার্বতীপুর" },

  { id: "gaibandha_sadar", districtId: "gaibandha", name: "Gaibandha Sadar", bnName: "গাইবান্ধা সদর" },
  { id: "govindaganj", districtId: "gaibandha", name: "Gobindaganj", bnName: "গোবিন্দগঞ্জ" },
  { id: "sundarganj", districtId: "gaibandha", name: "Sundarganj", bnName: "সুন্দরগঞ্জ" },

  { id: "kurigram_sadar", districtId: "kurigram", name: "Kurigram Sadar", bnName: "কুড়িগ্রাম সদর" },
  { id: "ulipur", districtId: "kurigram", name: "Ulipur", bnName: "উলিপুর" },
  { id: "nageshwari", districtId: "kurigram", name: "Nageshwari", bnName: "নাগেশ্বরী" },

  { id: "nilphamari_sadar", districtId: "nilphamari", name: "Nilphamari Sadar", bnName: "নীলফামারী সদর" },
  { id: "saidpur", districtId: "nilphamari", name: "Saidpur", bnName: "সৈয়দপুর" },
  { id: "panchagarh_sadar", districtId: "panchagarh", name: "Panchagarh Sadar", bnName: "পঞ্চগড় সদর" },
  { id: "tetulia", districtId: "panchagarh", name: "Tetulia", bnName: "তেঁতুলিয়া" },
  { id: "thakurgaon_sadar", districtId: "thakurgaon", name: "Thakurgaon Sadar", bnName: "ঠাকুরগাঁও সদর" },
  { id: "pirganj_thakurgaon", districtId: "thakurgaon", name: "Pirganj", bnName: "পীরগঞ্জ" },
  { id: "lalmonirhat_sadar", districtId: "lalmonirhat", name: "Lalmonirhat Sadar", bnName: "লালমনিরহাট সদর" },
  { id: "patgram", districtId: "lalmonirhat", name: "Patgram", bnName: "পাটগ্রাম" },

  // --- Mymensingh, Jamalpur, Netrokona, Sherpur ---
  { id: "mymensingh_sadar", districtId: "mymensingh", name: "Mymensingh Sadar (Kotwali)", bnName: "ময়মনসিংহ সদর" },
  { id: "muktagachha", districtId: "mymensingh", name: "Muktagachha", bnName: "মুক্তাগাছা" },
  { id: "fulbaria", districtId: "mymensingh", name: "Fulbaria", bnName: "ফুলবাড়িয়া" },
  { id: "trishal", districtId: "mymensingh", name: "Trishal", bnName: "ত্রিশাল" },
  { id: "bhaluka", districtId: "mymensingh", name: "Bhaluka", bnName: "ভালুকা" },
  { id: "gaffargaon", districtId: "mymensingh", name: "Gaffargaon", bnName: "গফরগাঁও" },
  { id: "ishwarganj", districtId: "mymensingh", name: "Ishwarganj", bnName: "ঈশ্বরগঞ্জ" },
  { id: "phulpur", districtId: "mymensingh", name: "Phulpur", bnName: "ফুলপুর" },
  { id: "tarakanda", districtId: "mymensingh", name: "Tarakanda", bnName: "তারাকান্দা" },
  { id: "haluaghat", districtId: "mymensingh", name: "Haluaghat", bnName: "হালুয়াঘাট" },
  { id: "dhobaura", districtId: "mymensingh", name: "Dhobaura", bnName: "ধোবাউড়া" },
  { id: "nandail", districtId: "mymensingh", name: "Nandail", bnName: "নান্দাইল" },

  { id: "jamalpur_sadar", districtId: "jamalpur", name: "Jamalpur Sadar", bnName: "জামালপুর সদর" },
  { id: "bakshiganj", districtId: "jamalpur", name: "Bakshiganj", bnName: "বকশীগঞ্জ" },
  { id: "dewanganj", districtId: "jamalpur", name: "Dewanganj", bnName: "দেওয়ানগঞ্জ" },
  { id: "islampur", districtId: "jamalpur", name: "Islampur", bnName: "ইসলামপুর" },
  { id: "madarganj", districtId: "jamalpur", name: "Madarganj", bnName: "মাদারগঞ্জ" },
  { id: "melandaha", districtId: "jamalpur", name: "Melandaha", bnName: "মেলান্দহ" },
  { id: "sarishabari", districtId: "jamalpur", name: "Sarishabari", bnName: "সরিষাবাড়ী" },

  { id: "netrokona_sadar", districtId: "netrokona", name: "Netrokona Sadar", bnName: "নেত্রকোণা সদর" },
  { id: "atpara", districtId: "netrokona", name: "Atpara", bnName: "আটপাড়া" },
  { id: "barhatta", districtId: "netrokona", name: "Barhatta", bnName: "বারহাট্টা" },
  { id: "durgapur_netrokona", districtId: "netrokona", name: "Durgapur", bnName: "দুর্গাপুর" },
  { id: "kalmakanda", districtId: "netrokona", name: "Kalmakanda", bnName: "কলমাকান্দা" },
  { id: "kendua", districtId: "netrokona", name: "Kendua", bnName: "কেন্দুয়া" },
  { id: "madan", districtId: "netrokona", name: "Madan", bnName: "মদন" },
  { id: "mohangonj", districtId: "netrokona", name: "Mohanganj", bnName: "মোহনগঞ্জ" },
  { id: "purbadhala", districtId: "netrokona", name: "Purbadhala", bnName: "পূর্বধলা" },

  { id: "sherpur_sadar", districtId: "sherpur", name: "Sherpur Sadar", bnName: "শেরপুর সদর" },
  { id: "jhenaigati", districtId: "sherpur", name: "Jhenaigati", bnName: "ঝিনাইগাতী" },
  { id: "nakla", districtId: "sherpur", name: "Nakla", bnName: "নকলা" },
  { id: "nalitabari", districtId: "sherpur", name: "Nalitabari", bnName: "নালিতাবাড়ী" },
  { id: "sreebardi", districtId: "sherpur", name: "Sreebardi", bnName: "শ্রীবরদী" },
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

  // Check country
  for (const c of COUNTRIES) {
    if (c !== "Bangladesh" && trimmed.includes(c)) {
      addr.country = c;
      break;
    }
  }

  // Extract labeled tags with regex (use word boundaries to avoid 'zila' matching inside 'upazila')
  const postOfficeMatch = trimmed.match(/(?:\bPost Office\b|\bPO\b|\bPostal Code\b|\bZIP\b|ডাকঘর|পোস্ট)\s*:\s*([^,]+)/i);
  if (postOfficeMatch) addr.postOffice = postOfficeMatch[1].trim();

  const upazilaMatch = trimmed.match(/(?:\bUpazila\b|\bThana\b|উপজেলা|থানা)\s*:\s*([^,]+)/i);
  if (upazilaMatch) addr.upazila = upazilaMatch[1].trim();

  const districtMatch = trimmed.match(/(?:\bDistrict\b|\bZila\b|জেলা)\s*:\s*([^,]+)/i);
  if (districtMatch) addr.district = districtMatch[1].trim();

  const divisionMatch = trimmed.match(/(?:\bDivision\b|বিভাগ)\s*:\s*([^,]+)/i);
  if (divisionMatch) addr.division = divisionMatch[1].trim();

  // Match division from catalog if not matched
  if (!addr.division) {
    for (const div of DIVISIONS) {
      if (new RegExp(`\\b${div.name}\\b`, "i").test(trimmed) || (div.bnName && trimmed.includes(div.bnName))) {
        addr.division = div.name;
        break;
      }
    }
  }

  // Match district from catalog if not matched
  if (!addr.district) {
    for (const dist of DISTRICTS) {
      if (new RegExp(`\\b${dist.name}\\b`, "i").test(trimmed) || (dist.bnName && trimmed.includes(dist.bnName))) {
        addr.district = dist.name;
        if (!addr.division) {
          const matchingDiv = DIVISIONS.find((d) => d.id === dist.divisionId);
          if (matchingDiv) addr.division = matchingDiv.name;
        }
        break;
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
          if (new RegExp(`\\b${upz.name}\\b`, "i").test(trimmed) || (upz.bnName && trimmed.includes(upz.bnName))) {
            addr.upazila = upz.name;
            break;
          }
        }
      }
    }
  }

  // Extract pure villageRoad by removing all labeled parts
  let cleanedVillage = trimmed
    .replace(/(?:\bDivision\b|বিভাগ)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bDistrict\b|\bZila\b|জেলা)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bUpazila\b|\bThana\b|উপজেলা|থানা)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bPost Office\b|\bPO\b|\bPostal Code\b|\bZIP\b|ডাকঘর|পোস্ট)\s*:\s*[^,]+/gi, "")
    .replace(/(?:\bVillage\b|\bRoad\b|\bStreet\b|\bHouse\b|গ্রাম|রাস্তা)\s*:\s*/gi, "")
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

/**
 * Serialize a structured address to a clean formatted string.
 */
export function serializeAddress(addr: StructuredAddress): string {
  return formatStructuredAddress(addr);
}
