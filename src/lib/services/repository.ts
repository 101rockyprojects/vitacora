import { supabase } from '$lib/supabase';
import type {
  Badge,
  Book,
  BookCategoryRating,
  BookRatingCategory,
  CalendarEvent,
  CalendarTodo,
  CoupleLink,
  DateIdea,
  Expense,
  LearningItem,
  MemoryPhoto,
  MovieRating,
  MovieWatchlist,
  SeriesProgress,
  WorkTodo,
  MovieWithRatings,
  Project,
  Reward,
  SkillsMd,
  Subscription,
  SuccessExperience,
  Task,
  TimeMachine,
  TimeMachineAnswer,
  TimeMachineLink,
  TimeMachineMedia,
  UsefulLink,
  UserBadge,
  XpLog
} from '$lib/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseSeriesProgress } from '$lib/utils/seriesProgress';

function withValidatedProgress<T extends MovieWatchlist>(movie: T): T {
  return { ...movie, series_progress: parseSeriesProgress(movie.series_progress) };
}

function requireUserId(userId?: string): string {
  if (!userId) {
    throw new Error('Missing authenticated user id');
  }
  return userId;
}

async function getPartnerIdFromTable(client: SupabaseClient<any, any, any>): Promise<string | null> {
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data: relation } = await client
    .from('partner_relations')
    .select('partner_id')
    .eq('user_id', user.id)
    .single();
  return relation?.partner_id || null;
}

export function createRepository(
  userId?: string,
  client: SupabaseClient<any, any, any> = supabase as SupabaseClient<any, any, any>
) {
  const uid = () => requireUserId(userId);

  return {
    auth: {
      signOut: () => client.auth.signOut(),
      signInWithPassword: (email: string, password: string) =>
        client.auth.signInWithPassword({ email, password }),
      signUp: (email: string, password: string, options?: { emailRedirectTo?: string }) => 
        client.auth.signUp({ email, password, options: options ? { emailRedirectTo: options.emailRedirectTo } : undefined }),
      updateUser: (data: Record<string, unknown>) => client.auth.updateUser({ data }),
      updateEmail: (email: string) => client.auth.updateUser({ email }),
      updatePassword: (password: string) => client.auth.updateUser({ password }),
      deleteAccount: () => client.rpc('delete_my_account')
    },

    tasks: {
      list: () =>
        client.from('tasks').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      listDoneIds: () =>
        client.from('tasks').select('id').eq('user_id', uid()).eq('status', 'done'),
      insert: (task: Omit<Task, 'id' | 'user_id'>) =>
        client.from('tasks').insert({ ...task, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<Task>) =>
        client.from('tasks').update(values).eq('id', id),
      remove: (id: string) => client.from('tasks').delete().eq('id', id)
    },

    projects: {
      list: () =>
        client.from('projects').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      listIds: () => client.from('projects').select('id').eq('user_id', uid()),
      insert: (project: Omit<Project, 'id' | 'user_id'>) =>
        client.from('projects').insert({ ...project, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<Project>) =>
        client.from('projects').update(values).eq('id', id),
      remove: (id: string) => client.from('projects').delete().eq('id', id)
    },

    links: {
      list: () =>
        client.from('useful_links').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      insert: (link: Omit<UsefulLink, 'id' | 'user_id'>) =>
        client.from('useful_links').insert({ ...link, user_id: uid() }),
      update: (id: string, values: Partial<UsefulLink>) =>
        client.from('useful_links').update(values).eq('id', id),
      getVisionBoard: () =>
        client
          .from('useful_links')
          .select('*')
          .eq('user_id', uid())
          .in('link_type', ['vision_board_image', 'vision_board_canva'])
          .order('created_at', { ascending: false })
          .limit(1),
      saveVisionBoard: async (url: string, linkType: 'vision_board_image' | 'vision_board_canva') => {
        await client
          .from('useful_links')
          .delete()
          .eq('user_id', uid())
          .in('link_type', ['vision_board_image', 'vision_board_canva']);
        return client.from('useful_links').insert({
          user_id: uid(),
          title: 'Vision Board Link',
          url,
          link_type: linkType
        });
      },
      remove: (id: string) => client.from('useful_links').delete().eq('id', id)
    },

    skillsMd: {
      list: () =>
        client.from('skills_md').select('*').eq('user_id', uid()).order('updated_at', { ascending: false }),
      insert: (payload: Omit<SkillsMd, 'id' | 'user_id'>) =>
        client.from('skills_md').insert({ ...payload, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<SkillsMd>) =>
        client.from('skills_md').update(values).eq('id', id)
    },

    books: {
      list: () =>
        client.from('books').select('*').eq('user_id', uid()).order('updated_at', { ascending: false }),
      listProgress: () =>
        client.from('books').select('current_page,total_pages').eq('user_id', uid()),
      insert: (book: Omit<Book, 'id' | 'user_id'>) =>
        client.from('books').insert({ ...book, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<Book>) =>
        client.from('books').update(values).eq('id', id),
      remove: (id: string) => client.from('books').delete().eq('id', id)
    },

    bookRatingCategories: {
      list: () =>
        client.from('book_rating_categories').select('*').eq('user_id', uid()).order('sort_order', { ascending: true }),
      create: (name: string) =>
        client.from('book_rating_categories').insert({ name, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<BookRatingCategory>) =>
        client.from('book_rating_categories').update(values).eq('id', id),
      remove: (id: string) =>
        client.from('book_rating_categories').delete().eq('id', id),
      reorder: async (ids: string[]) => {
        const updates = ids.map((id, i) => 
          client.from('book_rating_categories').update({ sort_order: i }).eq('id', id)
        );
        return Promise.all(updates);
      }
    },

    bookCategoryRatings: {
      listByBook: (bookId: string) =>
        client.from('book_category_ratings').select('*').eq('book_id', bookId),
      upsert: (bookId: string, categoryId: string, rating: number) =>
        client.from('book_category_ratings').upsert({
          book_id: bookId,
          category_id: categoryId,
          user_id: uid(),
          rating,
          updated_at: new Date().toISOString()
        }, { onConflict: 'book_id,category_id' }).select().single(),
      upsertMany: (bookId: string, ratings: { category_id: string; rating: number }[]) => {
        const rows = ratings.map(r => ({
          book_id: bookId,
          category_id: r.category_id,
          user_id: uid(),
          rating: r.rating,
          updated_at: new Date().toISOString()
        }));
        return client.from('book_category_ratings').upsert(rows, { onConflict: 'book_id,category_id' });
      },
      deleteByBook: (bookId: string) =>
        client.from('book_category_ratings').delete().eq('book_id', bookId)
    },

    learning: {
      list: () =>
        client.from('learning').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      listIds: () => client.from('learning').select('id').eq('user_id', uid()),
      insert: (item: Omit<LearningItem, 'id' | 'user_id'>) =>
        client.from('learning').insert({ ...item, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<LearningItem>) =>
        client.from('learning').update(values).eq('id', id),
      remove: (id: string) => client.from('learning').delete().eq('id', id)
    },

    memories: {
      list: () =>
        client.from('memory_album').select('*').eq('user_id', uid()).order('date', { ascending: false }),
      listIds: () => client.from('memory_album').select('id').eq('user_id', uid()),
      insert: (item: Omit<MemoryPhoto, 'id' | 'user_id'>) =>
        client.from('memory_album').insert({ ...item, user_id: uid() }),
      remove: (id: string) => client.from('memory_album').delete().eq('id', id)
    },

    calendar: {
      list: () =>
        client.from('calendar_events').select('*').eq('user_id', uid()).order('event_date', { ascending: true }),
      insert: (item: Omit<CalendarEvent, 'id' | 'user_id'>) =>
        client.from('calendar_events').insert({ ...item, user_id: uid() }),
      update: (id: string, values: Partial<CalendarEvent>) =>
        client.from('calendar_events').update(values).eq('id', id),
      remove: (id: string) => client.from('calendar_events').delete().eq('id', id)
    },

    calendarTodos: {
      list: () =>
        client.from('calendar_todos').select('*').eq('user_id', uid()).order('todo_date', { ascending: true }),
      insert: (item: Omit<CalendarTodo, 'id' | 'user_id'>) =>
        client.from('calendar_todos').insert({ ...item, user_id: uid() }),
      update: (id: string, values: Partial<CalendarTodo>) =>
        client.from('calendar_todos').update(values).eq('id', id),
      remove: (id: string) => client.from('calendar_todos').delete().eq('id', id)
    },

    workTodos: {
      list: () =>
        client.from('work_todos').select('*').eq('user_id', uid()).order('created_at', { ascending: true }),
      insert: (item: Omit<WorkTodo, 'id' | 'user_id'>) =>
        client.from('work_todos').insert({ ...item, user_id: uid() }),
      update: (id: string, values: Partial<WorkTodo>) =>
        client.from('work_todos').update(values).eq('id', id),
      remove: (id: string) => client.from('work_todos').delete().eq('id', id)
    },

    expenses: {
      list: () =>
        client.from('expenses').select('*').eq('user_id', uid()).order('expense_date', { ascending: false }),
      insert: (item: Omit<Expense, 'id' | 'user_id'>) =>
        client.from('expenses').insert({ ...item, user_id: uid() }),
      update: (id: string, values: Partial<Expense>) =>
        client.from('expenses').update(values).eq('id', id),
      remove: (id: string) => client.from('expenses').delete().eq('id', id)
    },

    subscriptions: {
      list: () =>
        client.from('subscriptions').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      listActive: () =>
        client.from('subscriptions').select('*').eq('user_id', uid()).eq('is_active', true),
      insert: (item: Omit<Subscription, 'id' | 'user_id'>) =>
        client.from('subscriptions').insert({ ...item, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<Subscription>) =>
        client.from('subscriptions').update(values).eq('id', id),
      remove: (id: string) => client.from('subscriptions').delete().eq('id', id)
    },

    successes: {
      list: () =>
        client.from('success_experiences').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      listDoneIds: () =>
        client.from('success_experiences').select('id').eq('user_id', uid()).eq('done', true),
      insert: (item: Omit<SuccessExperience, 'id' | 'user_id'>) =>
        client.from('success_experiences').insert({ ...item, user_id: uid() }).select().single(),
      update: (id: string, values: Partial<SuccessExperience>) =>
        client.from('success_experiences').update(values).eq('id', id),
      remove: (id: string) => client.from('success_experiences').delete().eq('id', id)
    },

    rewards: {
      list: () =>
        client.from('rewards').select('*').eq('user_id', uid()).order('date_awarded', { ascending: false }),
      insert: (item: Omit<Reward, 'id' | 'user_id'>) =>
        client.from('rewards').insert({ ...item, user_id: uid() }),
      update: (id: string, values: Partial<Reward>) =>
        client.from('rewards').update(values).eq('id', id),
      remove: (id: string) => client.from('rewards').delete().eq('id', id)
    },

    dateIdeas: {
      list: () =>
        client.from('date_ideas').select('*').eq('user_id', uid()).order('created_at', { ascending: true }),
      count: () =>
        client.from('date_ideas').select('id', { count: 'exact', head: true }).eq('user_id', uid()),
      insertMany: (ideas: Omit<DateIdea, 'id' | 'user_id'>[]) =>
        client.from('date_ideas').insert(ideas.map(idea => ({ ...idea, user_id: uid() }))),
      insert: (idea: Omit<DateIdea, 'id' | 'user_id'>) =>
        client.from('date_ideas').insert({ ...idea, user_id: uid() }),
      updateStatus: (id: string, status: DateIdea['status']) =>
        client.from('date_ideas').update({ status }).eq('id', id),
      remove: (id: string) => client.from('date_ideas').delete().eq('id', id)
    },

    movieWatchlist: {
      list: async () => {
        const partnerId = await getPartnerIdFromTable(client);
        const query = partnerId
          ? client
              .from('movie_watchlist')
              .select('*')
              .in('added_by', [uid(), partnerId])
          : client.from('movie_watchlist').select('*').eq('added_by', uid());
        const { data, error } = await query.order('created_at', { ascending: false });
        return {
          data: data?.map((movie: MovieWatchlist) => withValidatedProgress(movie)),
          error
        };
      },
      insertMany: (titles: string[], mediaType: 'movie' | 'series' = 'movie') =>
        client.from('movie_watchlist').insert(titles.map(t => ({ title: t.trim(), added_by: uid(), media_type: mediaType }))).select(),
      insert: (movie: Omit<MovieWatchlist, 'id' | 'added_by'>) =>
        client.from('movie_watchlist').insert({ ...movie, added_by: uid() }).select().single(),
      updateTitle: (id: string, title: string) =>
        client.from('movie_watchlist').update({ title }).eq('id', id),
      updatePoster: (id: string, posterUrl: string) =>
        client.from('movie_watchlist').update({ poster_url: posterUrl }).eq('id', id),
      updateResources: (id: string, resources: string) =>
        client.from('movie_watchlist').update({ resources }).eq('id', id),
      updateMediaType: (id: string, mediaType: 'movie' | 'series') =>
        client.from('movie_watchlist').update({ media_type: mediaType }).eq('id', id).select('id').maybeSingle(),
      updateSeriesProgress: (id: string, progress: SeriesProgress | null) =>
        client.rpc('update_series_progress', { p_movie_id: id, p_progress: progress }),
      remove: (id: string) => client.from('movie_watchlist').delete().eq('id', id)
    },

    movieRatings: {
      upsert: (movieId: string, rating: number) =>
        client.from('movie_ratings').upsert({
          movie_id: movieId,
          user_id: uid(),
          rating,
          updated_at: new Date().toISOString()
        }, { onConflict: 'movie_id,user_id' }).select().single(),
      listByMovie: (movieId: string) =>
        client.from('movie_ratings').select('*').eq('movie_id', movieId),
      listFused: async () => {
        const { data, error } = await client
          .from('movie_watchlist_with_ratings')
          .select('*')
          .order('avg_rating', { ascending: true })

        const formatted = data?.map(item => ({
          ...item,
          series_progress: parseSeriesProgress(item.series_progress),
          avg_rating: Number(item.avg_rating).toFixed(1)
        }))
        return { data: formatted, error };
      },
      listWithMovies: async () => {
        const partnerId = await getPartnerIdFromTable(client);

        if (partnerId) {
          const { data, error } = await client
            .from('movie_watchlist')
            .select('*, user_rating:movie_ratings!inner(rating)')
            .in('movie_ratings.user_id', [uid(), partnerId])
            .order('created_at', { ascending: false });
          return {
            data: data?.map((movie: MovieWatchlist) => withValidatedProgress(movie)),
            error
          };
        }

        const { data, error } = await client.from('movie_watchlist')
          .select('*, user_rating:movie_ratings!inner(rating)')
          .eq('movie_ratings.user_id', uid())
          .order('created_at', { ascending: false });
        return {
          data: data?.map((movie: MovieWatchlist) => withValidatedProgress(movie)),
          error
        };
      },
      listRated: async () => {
        const { data: movies } = await client
          .from('movie_watchlist')
          .select('*')
          .order('created_at', { ascending: false });

        if (!movies || movies.length === 0) return { data: [] as MovieWithRatings[] };

        const partnerId = await getPartnerIdFromTable(client);

        const { data: allRatings } = await client
          .from('movie_ratings')
          .select('*')
          .in('movie_id', movies.map((m: MovieWatchlist) => m.id!));

        const result: MovieWithRatings[] = movies.map(m => {
          const ratings = (allRatings || []).filter((r: MovieRating) => r.movie_id === m.id);
          const userRating = ratings.find((r: MovieRating) => r.user_id === uid());
          const partnerRating = partnerId ? ratings.find((r: MovieRating) => r.user_id === partnerId) : undefined;
          const allRatingsNums = ratings.map((r: MovieRating) => r.rating).filter(Boolean);
          const avg = allRatingsNums.length ? allRatingsNums.reduce((a: number, b: number) => a + b, 0) / allRatingsNums.length : 0;
          return {
            ...m,
            series_progress: parseSeriesProgress(m.series_progress),
            user_rating: userRating?.rating,
            partner_rating: partnerRating?.rating,
            avg_rating: avg.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
            total_ratings: allRatingsNums.length
          } as MovieWithRatings;
        });

        return { data: result.sort((a, b) => (b.avg_rating || 0) - (a.avg_rating || 0)) };
      }
    },

    badges: {
      list: () => client.from('badges').select('*'),
      insert: (badge: Omit<Badge, 'id'>) => client.from('badges').insert(badge)
    },

    userBadges: {
      list: () =>
        client.from('user_badges').select('*, badge:badges(*)').eq('user_id', uid()),
      listIds: () => client.from('user_badges').select('id').eq('user_id', uid()),
      insert: (payload: Omit<UserBadge, 'id' | 'user_id'>) =>
        client.from('user_badges').insert({ ...payload, user_id: uid() })
    },

    xp: {
      insertLog: (payload: Omit<XpLog, 'id' | 'user_id'>) =>
        client.from('xp_log').insert({ ...payload, user_id: uid() }),
      listSummary: () =>
        client.from('xp_log').select('area, xp_gained').eq('user_id', uid()),
      listLogs: () =>
        client.from('xp_log').select('*').eq('user_id', uid()).order('date', { ascending: false }).limit(20)
    },

    storage: {
      uploadMemory: (path: string, file: File) => client.storage.from('memories').upload(path, file),
      getMemorySignedUrl: async (path: string) => {
        const { data, error } = await client.storage
          .from('memories')
          .createSignedUrl(path, 157784760); // 5 years in seconds
        if (error || !data) {
          console.error('Signed URL error:', error);
          return null;
        }
        return data.signedUrl;
      },
      deleteMemory: (path: string) => client.storage.from('memories').remove([path]),
      uploadTimeMachineMedia: (path: string, file: Blob, contentType: string) =>
        client.storage.from('time-machine').upload(path, file, { contentType, upsert: false }),
      getTimeMachineSignedUrl: async (path: string) => {
        const { data, error } = await client.storage
          .from('time-machine')
          .createSignedUrl(path, 300);
        if (error || !data) {
          console.error('Time machine signed URL error:', error);
          return null;
        }
        return data.signedUrl;
      },
      deleteTimeMachineMedia: (path: string) =>
        client.storage.from('time-machine').remove([path])
    },

    partner: {
      generateCode: () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 6; i++) {
          code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return code;
      },

      getProfile: async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;

        const { data: partnerCode } = await client
          .from('partner_codes')
          .select('code')
          .eq('user_id', user.id)
          .single();

        const { data: partnerRelation } = await client
          .from('partner_relations')
          .select('partner_id, connected_at')
          .eq('user_id', user.id)
          .single();

        return {
          id: user.id,
          email: user.email,
          partner_code: partnerCode?.code || null,
          partner_id: partnerRelation?.partner_id || null,
          partner_since: partnerRelation?.connected_at 
            ? new Date(partnerRelation.connected_at).toISOString() 
            : null
        };
      },

      setPartnerCode: async (code: string) => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data: codeExists } = await client
          .from('partner_codes')
          .select('user_id')
          .eq('code', code.toUpperCase())
          .neq('user_id', user.id)
          .single();

        if (codeExists) {
          throw new Error('Code already in use');
        }

        const { error } = await client
          .from('partner_codes')
          .upsert({ user_id: user.id, code: code.toUpperCase(), email: user.email || '' }, { onConflict: 'user_id' });

        if (error) throw error;
      },

      searchByCode: async (code: string) => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;

        const { data: found } = await client
          .from('partner_codes')
          .select('user_id, code, email')
          .eq('code', code.toUpperCase())
          .neq('user_id', user.id)
          .single();

        if (!found) return null;

        const { data: existingRelation } = await client
          .from('partner_relations')
          .select('partner_id')
          .eq('user_id', found.user_id)
          .single();

        return {
          id: found.user_id,
          email: found.email || '',
          partner_code: found.code,
          partner_id: existingRelation?.partner_id || null
        };
      },

      connect: async (partnerId: string) => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { error: rpcError } = await client.rpc('connect_partners', {
          user_a_id: user.id,
          user_b_id: partnerId
        });

        if (rpcError) throw rpcError;
      },

      disconnect: async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data: relation } = await client
          .from('partner_relations')
          .select('partner_id')
          .eq('user_id', user.id)
          .single();

        if (!relation) return;

        const { error: rpcError } = await client.rpc('disconnect_partners', {
          user_a_id: user.id,
          user_b_id: relation.partner_id
        });

        if (rpcError) throw rpcError;
      },

      getPartnerIdeas: async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { data: [] };

        const { data: relation } = await client
          .from('partner_relations')
          .select('partner_id')
          .eq('user_id', user.id)
          .single();

        if (!relation?.partner_id) return { data: [] };

        return client
          .from('date_ideas')
          .select('*')
          .eq('user_id', relation.partner_id)
          .order('created_at', { ascending: true });
      },

      getPartnerProfile: async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;

        const { data: relation } = await client
          .from('partner_relations')
          .select('partner_id, connected_at')
          .eq('user_id', user.id)
          .single();

        if (!relation?.partner_id) return null;

        const { data: partnerCode } = await client
          .from('partner_codes')
          .select('email')
          .eq('user_id', relation.partner_id)
          .single();

        return {
          id: relation.partner_id,
          email: partnerCode?.email || '',
          partner_since: relation.connected_at ? new Date(relation.connected_at).toISOString() : undefined
        };
      }
    },

    coupleLinks: {
      list: () =>
        client.from('couple_links').select('*').eq('user_id', uid()).order('created_at', { ascending: false }),
      insert: (link: Omit<CoupleLink, 'id' | 'user_id'>) =>
        client.from('couple_links').insert({ ...link, user_id: uid() }),
      update: (id: string, values: Partial<CoupleLink>) =>
        client.from('couple_links').update(values).eq('id', id),
      remove: (id: string) => client.from('couple_links').delete().eq('id', id)
    },

    timeMachines: {
      list: () =>
        client.from('time_machines').select('*').order('open_date', { ascending: true }),
      insert: (machine: Omit<TimeMachine, 'id' | 'created_by' | 'created_at'>) =>
        client.from('time_machines').insert({ ...machine, created_by: uid() }).select().single(),
      updateMeta: (id: string, values: Pick<TimeMachine, 'name' | 'description'>) =>
        client.from('time_machines').update(values).eq('id', id),
      remove: (id: string) => client.from('time_machines').delete().eq('id', id),

      questions: {
        list: (machineId: string) =>
          client.from('time_machine_questions').select('*').eq('machine_id', machineId).order('created_at', { ascending: true }),
        insert: (machineId: string, question: string) =>
          client.from('time_machine_questions').insert({ machine_id: machineId, question }).select().single(),
        remove: (id: string) => client.from('time_machine_questions').delete().eq('id', id)
      },

      answers: {
        listByQuestions: async (questionIds: string[]): Promise<{ data: TimeMachineAnswer[] | null; error: unknown }> => {
          if (questionIds.length === 0) return { data: [] as TimeMachineAnswer[], error: null };
          const { data, error } = await client
            .from('time_machine_answers')
            .select('*')
            .in('question_id', questionIds);
          return { data: data as TimeMachineAnswer[] | null, error };
        },
        upsert: (questionId: string, answer: string) =>
          client.from('time_machine_answers').upsert({
            question_id: questionId,
            user_id: uid(),
            answer,
            updated_at: new Date().toISOString()
          }, { onConflict: 'question_id,user_id' }).select().single()
      },

      media: {
        list: (machineId: string) =>
          client.from('time_machine_media').select('*').eq('machine_id', machineId).order('created_at', { ascending: true }),
        insert: (item: Omit<TimeMachineMedia, 'id' | 'user_id' | 'created_at'>) =>
          client.from('time_machine_media').insert({ ...item, user_id: uid() }).select().single(),
        remove: (id: string) => client.from('time_machine_media').delete().eq('id', id)
      },

      links: {
        list: (machineId: string) =>
          client.from('time_machine_links').select('*').eq('machine_id', machineId).order('created_at', { ascending: true }),
        insert: (item: Omit<TimeMachineLink, 'id' | 'user_id' | 'created_at'>) =>
          client.from('time_machine_links').insert({ ...item, user_id: uid() }).select().single(),
        update: (id: string, values: Pick<TimeMachineLink, 'url' | 'title' | 'description' | 'og_image'>) =>
          client.from('time_machine_links').update(values).eq('id', id),
        remove: (id: string) => client.from('time_machine_links').delete().eq('id', id)
      }
    }
  };
}
