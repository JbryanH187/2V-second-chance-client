import type { Category, Condition, ColorFamily, Fit, ItemStatus, Occasion, Size, Sleeve, TechFeature } from "../lib/domain";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "user";
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface ItemCard {
  id: string;
  title: string;
  priceCents: number;
  originalPriceCents: number | null;
  condition: Condition;
  category: Category;
  brand: string;
  model: string;
  city: string;
  imagePath: string | null;
  publishedAt: string | null;
  size: Size | null;
  fit: Fit | null;
  sleeve: Sleeve | null;
  occasion: Occasion | null;
  color: string | null;
  colorFamily: ColorFamily | null;
  techFeatures: TechFeature[];
  /** First sentence of the description that tells something: the seller's voice. Null when there is none. */
  excerpt?: string | null;
}

export type MatchMode = "fulltext" | "fuzzy" | "none";

export type Facet = Record<string, number>;

/** "Quizá quisiste decir …": the API's correction of a typo. */
export interface DidYouMean {
  query: string;
  similarity: number;
}

export interface SearchResponse {
  items: ItemCard[];
  nextCursor: string | null;
  total: number;
  matchMode: MatchMode;
  didYouMean?: DidYouMean | null;
  /** Names the catalogue does have that sound like the query. */
  suggestions?: string[];
  facets?: Partial<Record<"category" | "condition" | "size" | "colorFamily", Facet>>;
}

export interface BrandsResponse {
  brands: Array<{ brand: string; count: number }>;
}

export interface ItemDetail extends ItemCard {
  sellerId?: string;
  seller?: { id: string; displayName: string; city: string | null };
  status: ItemStatus;
  version: number;
  reservedAt: string | null;
  reservedByMe?: boolean;
  /** Only for the buyer and the seller of the current reservation. */
  conversationId?: string | null;
  holdUntil?: string | null;
  description: string;
  imageCredit: string | null;
  material: string | null;
}

/** Row of GET /api/me/items. Carries status and version, which the public card does not. */
export type OwnItem = ItemCard & { status: ItemStatus; version: number; pausedByAdmin?: boolean };

export interface OwnItemsResponse {
  items: OwnItem[];
  nextCursor: string | null;
}

export interface ReservationsResponse {
  items: Array<ItemCard & { status?: ItemStatus; reservedAt?: string | null; conversationId?: string | null; holdUntil?: string | null }>;
}

export interface FeaturedResponse {
  items: ItemCard[];
}

export interface Meeting {
  messageId: string;
  place: string;
  at: string;
  status: "proposed" | "accepted" | "superseded";
  mine: boolean;
}

export interface Message {
  id: string;
  mine: boolean;
  kind: "text" | "meeting";
  body: string | null;
  meeting: Meeting | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  role: "buyer" | "seller";
  counterpart: { displayName: string };
  item: { id: string; title: string; imagePath: string | null; priceCents: number; status: ItemStatus };
  holdUntil: string | null;
  closedAt: string | null;
  meeting: Meeting | null;
  lastMessage: { body: string; createdAt: string; mine: boolean } | null;
  unread: number;
}

export interface ConversationsResponse {
  items: Conversation[];
}

export interface ConversationResponse {
  conversation: Conversation;
  messages: Message[];
  /** How every proposal stands now, oldest first: an incremental read does not repeat old messages. */
  meetings: Meeting[];
}

export interface UploadResponse {
  imagePath: string;
}
