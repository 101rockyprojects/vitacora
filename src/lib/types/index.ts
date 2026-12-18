export interface Book {
  id?: string;
  user_id?: string;
  title: string;
  current_page: number;
  total_pages: number;
  notes?: string;
  cover_url?: string;
  rating?: number;
  rating_mode?: 'default' | 'calculated';
  created_at?: string;
  updated_at?: string;
}

export interface BookRatingCategory {
  id?: string;
  user_id?: string;
  name: string;
  sort_order?: number;
  created_at?: string;
}

export interface BookCategoryRating {
  id?: string;
  book_id: string;
  category_id: string;
  user_id?: string;
  rating: number;
  created_at?: string;
  updated_at?: string;
}

export interface BookWithRating extends Book {
  display_rating?: number;
  category_ratings?: { category_id: string; name: string; rating: number }[];
}

export interface LearningItem {
  id?: string;
  user_id?: string;
  topic: string;
  resource_link?: string;
  notes?: string;
  image_url?: string;
  created_at?: string;
}

export interface MemoryPhoto {
  id?: string;
  user_id?: string;
  date: string;
  photo_url?: string;
  description: string;
  created_at?: string;
}

export interface CalendarEvent {
  id?: string;
  user_id?: string;
  event_name: string;
  event_date: string;
  type: 'special_day' | 'event';
  created_at?: string;
}

export interface SuccessExperience {
  id?: string;
  user_id?: string;
  goal_description: string;
  completed_date?: string | null;
  done: boolean;
  reflection?: string;
  created_at?: string;
}

export interface Reward {
  id?: string;
  user_id?: string;
  achievement_name: string;
  reward_given: string;
  date_awarded: string;
  created_at?: string;
}

export interface Task {
  id?: string;
  user_id?: string;
  title: string;
  description?: string;
  status: 'to_do' | 'doing' | 'done' | 'to_review';
  due_date?: string;
  tags?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface Project {
  id?: string;
  user_id?: string;
  name: string;
  description?: string;
  inspiration_link?: string;
  github_link?: string;
  deploy_link?: string;
  created_at?: string;
}

export interface UsefulLink {
  id?: string;
  user_id?: string;
  title: string;
  url: string;
  link_type?: 'general' | 'vision_board_image' | 'vision_board_canva';
  created_at?: string;
}

export interface SkillsMd {
  id?: string;
  user_id?: string;
  content: string;
  updated_at?: string;
}

export interface DateIdea {
  id?: string;
  user_id?: string;
  idea_text: string;
  status: 'pending' | 'done';
  link?: string;
  created_at?: string;
}

export interface XpLog {
  id?: string;
  user_id?: string;
  source_type: string;
  source_id?: string;
  xp_gained: number;
  area: string;
  date?: string;
  message?: string;
}

export interface Badge {
  id?: string;
  name: string;
  description: string;
  icon: string;
  condition_type: string;
  condition_value: number;
}

export interface UserBadge {
  id?: string;
  user_id?: string;
  badge_id: string;
  awarded_at?: string;
  badge?: Badge;
}

export interface CalendarTodo {
  id?: string;
  user_id?: string;
  name: string;
  todo_date: string;
  created_at?: string;
}

export interface WorkTodo {
  id?: string;
  user_id?: string;
  name: string;
  done: boolean;
  created_at?: string;
}

export interface Expense {
  id?: string;
  user_id?: string;
  name: string;
  category: string;
  cost: number;
  expense_date: string;
  created_at?: string;
}

export interface ExpenseCategory {
  name: string;
  total: number;
  percentage: number;
}

export interface AreaXP {
  area: string;
  xp: number;
  level: number;
  label: string;
  color: string;
}

export interface SeriesSeasonProgress {
  season: number;
  episodes: number;
  watched: number;
}

export interface SeriesProgress {
  seasons: SeriesSeasonProgress[];
}

export interface MovieWatchlist {
  id?: string;
  added_by?: string;
  title: string;
  poster_url?: string;
  resources?: string;
  media_type?: 'movie' | 'series';
  series_progress?: SeriesProgress | null;
  created_at?: string;
}

export interface MovieRating {
  id?: string;
  movie_id: string;
  user_id?: string;
  rating: number;
  created_at?: string;
  updated_at?: string;
}

export interface MovieWithRatings extends MovieWatchlist {
  user_rating?: number;
  partner_rating?: number;
  avg_rating?: number;
  total_ratings?: number;
}

export interface CoupleLink {
  id?: string;
  user_id?: string;
  url: string;
  title?: string;
  description?: string;
  og_image?: string;
  created_at?: string;
}

export interface Subscription {
  id?: string;
  user_id?: string;
  name: string;
  category: string;
  cost: number;
  start_date: string;
  period_months: number;
  is_active: boolean;
  last_paid_date?: string;
  created_at?: string;
}

export type TimeMachinePhase = 'upcoming' | 'editable' | 'sealed' | 'opened';

export interface TimeMachine {
  id?: string;
  created_by?: string;
  partner_id: string;
  name: string;
  description: string;
  start_date: string;
  seal_date: string;
  open_date: string;
  created_at?: string;
}

export interface TimeMachineQuestion {
  id?: string;
  machine_id?: string;
  question: string;
  created_at?: string;
}

export interface TimeMachineAnswer {
  id?: string;
  question_id: string;
  user_id?: string;
  answer: string;
  created_at?: string;
  updated_at?: string;
}

export interface TimeMachineMedia {
  id?: string;
  machine_id?: string;
  user_id?: string;
  kind: 'photo' | 'video';
  storage_path: string;
  mime_type: string;
  caption: string;
  created_at?: string;
}

export interface TimeMachineLink {
  id?: string;
  machine_id?: string;
  user_id?: string;
  url: string;
  title: string;
  description: string;
  og_image: string;
  created_at?: string;
}
