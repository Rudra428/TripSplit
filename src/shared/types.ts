export type TripRole = 'admin' | 'member';

export type TripStatus = 'active' | 'closed';

export type TravelMode =
  | 'car'
  | 'bus'
  | 'train'
  | 'flight'
  | 'bike'
  | 'walking';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'shares' | 'exact';

export type CurrencyCode =
  | 'INR'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'AUD'
  | 'CAD'
  | 'SGD';

export interface Trip {
  id: string;
  joinCode: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  baseCurrency: CurrencyCode;
  status: TripStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
}

export interface TripMember {
  id: string;
  tripId: string;
  name: string;
  role: TripRole;
  joinedAt: string; // ISO datetime or YYYY-MM-DDTHH:mm
  leftAt: string | null;
  isActive: boolean;
  avatarColor: string;
  upiId?: string | null;
}

export interface RouteStop {
  id: string;
  tripId: string;
  orderIndex: number;
  name: string;
  stopType: 'origin' | 'stop' | 'destination';
  arrivalAt: string | null;
  departureAt: string | null;
  durationMinutes: number | null;
  notes: string;
  lat: number | null;
  lng: number | null;
  version: number;
}

export interface RouteLeg {
  id: string;
  tripId: string;
  fromStopId: string;
  toStopId: string;
  travelMode: TravelMode;
  estimatedMinutes: number | null;
  distanceKm: number | null;
  notes: string;
}

export interface ExpenseSplit {
  memberId: string;
  amountMinor: number; // Integer minor units (paise/cents)
}

export interface Expense {
  id: string;
  tripId: string;
  stopId: string | null;
  title: string;
  amountMinor: number;
  category: ExpenseCategory;
  expenseDate: string; // YYYY-MM-DD or ISO datetime
  paidByMemberId: string;
  splitType: SplitType;
  isFixedUpfront: boolean;
  adminOverrideApplied: boolean;
  notes: string;
  createdByMemberId: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  splits: ExpenseSplit[];
}

export interface SettlementPaymentRecord {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  isPaid: boolean;
  paidAt: string | null;
}

export interface ActivityLog {
  id: string;
  tripId: string;
  actorName: string;
  actionType:
    | 'trip_created'
    | 'trip_updated'
    | 'trip_closed'
    | 'trip_reopened'
    | 'member_joined'
    | 'member_left'
    | 'member_rejoined'
    | 'member_role_changed'
    | 'stop_added'
    | 'stop_updated'
    | 'stop_reordered'
    | 'stop_removed'
    | 'leg_updated'
    | 'expense_added'
    | 'expense_updated'
    | 'expense_deleted'
    | 'settlement_marked';
  summary: string;
  createdAt: string;
}

export interface MemberBalance {
  memberId: string;
  name: string;
  role: TripRole;
  isActive: boolean;
  joinedAt: string;
  leftAt: string | null;
  avatarColor: string;
  totalPaidMinor: number;
  totalConsumedMinor: number;
  netBalanceMinor: number; // > 0 means owed money; < 0 means owes money
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromName: string;
  fromColor: string;
  toMemberId: string;
  toName: string;
  toColor: string;
  toUpiId?: string | null;
  amountMinor: number;
  isPaid: boolean;
  paidAt: string | null;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  amountMinor: number;
  percentage: number;
  count: number;
}

export interface DayBreakdownItem {
  date: string; // YYYY-MM-DD
  amountMinor: number;
  count: number;
}

export interface StopBreakdownItem {
  stopId: string | null;
  stopName: string;
  amountMinor: number;
  count: number;
}

export interface TripAnalytics {
  totalCostMinor: number;
  perPersonAverageMinor: number;
  expenseCount: number;
  memberBalances: MemberBalance[];
  settlementTransfers: SettlementTransfer[];
  categoryBreakdown: CategoryBreakdownItem[];
  dayBreakdown: DayBreakdownItem[];
  stopBreakdown: StopBreakdownItem[];
  rawPairwiseTransferCount: number;
  simplifiedTransferCount: number;
}

export interface TripSnapshot {
  trip: Trip;
  members: TripMember[];
  stops: RouteStop[];
  legs: RouteLeg[];
  expenses: Expense[];
  settlementPayments: SettlementPaymentRecord[];
  activities: ActivityLog[];
  analytics: TripAnalytics;
}
