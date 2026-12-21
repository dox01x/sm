export const SETTINGS_TAB_IDS = [
  "school",
  "homepage",
  "academic",
  "exam_rates",
  "integrations",
  "appearance",
  "security",
] as const;

export type SettingsTabId = (typeof SETTINGS_TAB_IDS)[number];

export interface SchoolProfileState {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  logo_url: string;
  eiin: string;
  school_code: string;
  website: string;
  admission_url: string;
  government_text: string;
  principal_name: string;
  established_year: string;
  current_academic_year: string;
  last_promotion_year: string;
}

export interface GuestInvigilatorConfig {
  id: string;
  name: string;
  designation?: string;
  phone?: string;
  default_duties?: number;
}
