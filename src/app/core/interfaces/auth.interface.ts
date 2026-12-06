// Simplified registration - only required fields
export interface SignupRequest {
  email: string;
  password: string;
  password_confirmation: string;
  role: 'Buyer' | 'Seller';
  /** Signing up from an agent's customer invite link adds the agent's parcel to the new account. */
  customer_invitation_id?: string;
  invitation_token?: string;
  // Optional fields that can be filled later (free text)
  firstname?: string;
  lastname?: string;
  gender?: 'Male' | 'Female' | 'Other';
  phone?: string;
  region?: string;
  district?: string;
  country?: string;
  ward?: string;
  address?: string;
}

export interface SignupResponse {
  message: string;
  data: {
    user: User;
    uuid: string;
    email_verification_required: boolean;
  };
  statusCode: number;
}

export interface LoginRequest {
  login: string; // email address
  password: string;
}

export interface LoginResponse {
  token: string;
  token_type: string;
  data: User;
  profile: {
    is_complete: boolean;
    missing_fields: string[];
  };
}

// Google sign-in: POST /auth/google
export interface GoogleLoginRequest {
  id_token: string;
  role?: 'Buyer' | 'Seller';
}

/** Returned for a new Google user who has not chosen a role yet; no account exists yet. */
export interface GoogleRoleRequiredResponse {
  requires_role: true;
  message: string;
  data: {
    email: string;
    firstname: string | null;
    lastname: string | null;
  };
}

/** Password (or Google) accepted, but two-factor authentication still needs the app code. */
export interface TwoFactorChallengeResponse {
  two_factor_required: true;
  /** Short-lived, single-use ticket for POST /login/two-factor. */
  challenge: string;
  message: string;
}

export type SignInResponse = LoginResponse | TwoFactorChallengeResponse;

export type GoogleLoginResponse = LoginResponse | GoogleRoleRequiredResponse | TwoFactorChallengeResponse;

// Email verification interfaces
export interface EmailVerificationRequest {
  email: string;
}

export interface EmailVerificationResponse {
  message: string;
  data?: {
    uuid: string;
    expires_at: string;
  };
}

export interface VerifyEmailParams {
  uuid: string;
  token: string;
}

export interface VerifyEmailResponse {
  message: string;
  data?: {
    user: User;
  };
}

export interface User {
  id: number;
  uuid: string;
  firstname: string;
  lastname: string;
  gender: string;
  email: string;
  phone: string | null;
  region: string | null;
  district: string | null;
  country: string | null;
  ward: string | null;
  address: string | null;
  profile_photo: string | null;
  role: string;
  is_email_verified: boolean;
  is_agent_verified: boolean;
  is_admin: boolean;
  is_agency_staff?: boolean;
  /** Authenticator-app two-factor authentication is on. */
  two_factor_enabled?: boolean;
  is_profile_complete: boolean;
  email_verified_at: string | null;
  agent_verified_at: string | null;
  agent_verification_requested_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgentProfile {
  id?: number;
  user_id?: number;
  availability_status: 'available' | 'busy' | 'offline';
  base_price: number | null;
  currency: string;
  price_per_km: number | null;
  max_delivery_distance: number | null;
  avg_delivery_time: string | null;
  bio: string | null;
  id_number: string | null;
  is_verified: boolean;
  image: string | null;
  specializations: string[];
  transport_methods: string[];
  // Agent stats (read-only)
  total_deliveries: number;
  rating: number;
  total_reviews: number;
  success_rate: number;
  contact_phone?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  created_at?: string;
  updated_at?: string;
}

// Combined agent profile for display (merges User + AgentProfile)
export interface Agent extends User {
  availability_status: 'available' | 'busy' | 'offline';
  base_price: number | null;
  currency: string;
  price_per_km: number | null;
  max_delivery_distance: number | null;
  avg_delivery_time: string | null;
  bio: string | null;
  id_number: string | null;
  is_verified: boolean; // Agent profile verified status
  image: string | null;
  specializations: string[];
  transport_methods: string[];
  total_deliveries: number;
  rating: number;
  total_reviews: number;
  success_rate: number;
  // Public contact channels shown on the agent profile
  contact_phone?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  facebook?: string | null;
}

export interface Region {
  id: number;
  name: string;
  districts_count?: number;
  districts?: District[];
}

export interface District {
  id: number;
  name: string;
  region_id: number;
  region?: Region;
}

export interface ApiError {
  message: string;
  errors?: Record<string, string[]>;
}

export interface UpdateProfileRequest {
  firstname?: string;
  lastname?: string;
  gender?: 'Male' | 'Female' | 'Other';
  phone?: string;
  region?: string;
  district?: string;
  country?: string;
  ward?: string;
  address?: string;
  // Admin Account page only: email changes require the current password.
  email?: string;
  current_password?: string;
}

export interface UpdateProfileResponse {
  data: User;
  statusCode: number;
  message: string;
  profile?: {
    is_complete: boolean;
    missing_fields: string[];
  };
}

// Agent profile update request
export interface UpdateAgentProfileRequest {
  availability_status?: 'available' | 'busy' | 'offline';
  base_price?: number;
  currency?: string;
  price_per_km?: number | null;
  max_delivery_distance?: number | null;
  avg_delivery_time?: string | null;
  bio?: string | null;
  contact_phone?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  id_number?: string | null;
  specializations?: string[];
  transport_methods?: string[];
}

export interface AgentProfileResponse {
  data: Agent;
  statusCode: number;
  message: string;
}

// Agent verification interfaces
export interface AgentVerificationRequestResponse {
  message: string;
  data?: {
    requested_at: string;
    status: 'pending' | 'verified' | 'rejected';
  };
}

export interface AgentVerificationStatus {
  is_verified: boolean;
  verified_at?: string;
  verified_by?: string;
  requested_at?: string;
}

// Profile completion interface
export interface ProfileCompletionStatus {
  is_complete: boolean;
  missing_fields: string[];
}

export interface ProfileCompletionResponse {
  message: string;
  data: ProfileCompletionStatus;
}
