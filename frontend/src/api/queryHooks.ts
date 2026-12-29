import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useDebounce, useKpApi } from "../hooks"
import type { Region } from "../types/api/region"
import type { Server } from "../types/api/server"
import type { ExpansionResponse, Raid } from "../types/api/expansion"
import type { CardVariant } from "../components/Card"
import type { Tab } from "../components/Planner/planTypes"
import type { User as UserType } from "../types/api/user"


export const useMe = () => {
    const { url, headers, enabled } = useKpApi("/me")
    return useQuery({
        queryKey: ["me"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<UserType>)
    })
}

export const useRegions = () => {
    const { url, headers, enabled } = useKpApi("/regions")
    return useQuery({
        queryKey: ["regions"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<Region>)
    })
}

export type NewsItem = {
    id: number
    title: string
    body: string
    published_at: string
}

export const useGetNews = () => {
    const { url, headers, enabled } = useKpApi("/news")
    return useQuery({
        queryKey: ["news"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<NewsItem[]>)
    })
}

export type SpecializationSummary = {
    id: number
    name: string
    icon_url: string
}

export type ClassWithSpecs = {
    id: number
    name: string
    color: string
    icon_url: string
    specializations: SpecializationSummary[]
}

export const useGetClasses = () => {
    const { url, headers, enabled } = useKpApi("/classes")
    return useQuery({
        queryKey: ["classes"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<ClassWithSpecs[]>)
    })
}

export const useServers = (region_filter?: string) => {
    const filter = region_filter ?? ''
    const { url, headers, enabled } = useKpApi('/servers', ["region", filter])
    return useQuery({
        queryKey: ["servers"],
        enabled,
        queryFn: () => fetch(url,{
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<Server[]>) 
    })
}

export type Wishlist = {
    id: number
    wowaudit_id: number
    name: string
    description: string
    fight_style: string
    number_of_bosses: number
    fight_duration: number 
    sockets: boolean
    pi: boolean
    expert_mode: boolean
    match_equipped_gear: boolean
    upgrade_level: number 
    upgrade_level_mythic: number 
    upgrade_level_heroic: number
    upgrade_level_normal: number 
    upgrade_level_lfr: number 
    upgrade_level_raid_finder: number 
}

export type Character = {
    id: number
    player_id: number
    name: string
    class: string
    realm: string
    region: string
    is_main: boolean
    specialization_id: number | null
    specialization: SpecializationSummary | null
    created_at: string
    updated_at: string
}

export type Player = {
    id: number
    team_id: number
    user_id: number | null
    user: User | null
    name: string
    battletag: string
    characters: Character[] | null
    created_at: string
    updated_at: string
}

export type Team = {
        id: number,
        name: string,
        server: string,
        region: string,
        rio_url: string,
        // Warcraft Logs team tag whose reports count (0 = all reports).
        wcl_guild_tag_id?: number,
        wowaudit_integration: boolean,
        wowaudit_data_synced_at: string,
        wowaudit_url: string,
        wowaudit_api_key: string,
        wowutils_integration: boolean,
        wowutils_group_id: string,
        // The real key is never sent back down (see Team.WowUtilsApiKey on
        // the backend) — this just tells the settings UI whether one's
        // already saved, so it can render "configured" without the value.
        wowutils_api_key_set: boolean,
        wishlist_configs: Wishlist[] | null
        roles: MyRole[]
        players: Player[] | null
        invite_links: InviteLink[]
        phases: []
    }

export type User = {
        id: number,
        email: string,
        name: string,
        created_at: string,
        fist_login: boolean,
        btag: string,
        bnet_profile_data: null,
        roles: null
    }


export type MyRole = {
    id: number,
    team_id: number,
    name: string,
    team: Team,
    user_id: number,
    user: User


}

export const useMyTeams = () => {
    const { url, headers, enabled} = useKpApi('/me/teams')
    return useQuery({
        queryKey: ["my_teams"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<MyRole[]>)
    })
}


export const useCurrentBosses = () => {
    const { url, headers, enabled} = useKpApi('/bosses')
    return useQuery({
        queryKey: ["current_bosses"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json())
    })
}

export const useCurrentExpansion = () => {
    const {url, headers, enabled} = useKpApi('/expansions')
    return useQuery({
        queryKey: ["current_expansion"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<ExpansionResponse>)
    })
}

// Current-tier raids (and their bosses), sorted by order — not team-scoped,
// since raids/bosses are shared reference data across all teams. Shared by
// LootBossSidebar and the Raid-Wide matrix so both use the exact same
// current-tier boss set.
export const useCurrentRaids = (): Raid[] => {
    const { data: expData } = useCurrentExpansion()
    return (
        expData
            ?.flatMap((exp) => exp?.seasons?.filter((s) => s?.is_current) ?? [])
            ?.flatMap((s) => s?.raids ?? [])
            ?.sort((a, b) => a.order - b.order) ?? []
    )
}

export type DiffOp = {
    type: "equal" | "insert" | "delete"
    lines: string[]
}

type Note = {
    id: number
    section_id: number
    content: string
    version: number
    has_diff: boolean
    diffs?: DiffOp[]
    created_at: string
    updated_at: string
}

type Boss = {
    id: number
    name: string
    order: number
    slug: string
    splash_img_url: string
    icon_img_url: string
    raid_id: number
}

export type Section = {
    id: number
    name: string
    description: string
    variant: CardVariant
    tags: string
    team_id: number
    team: Team
    boss_id: number
    boss: Boss
    notes: Note[]
    created_at: string
    updated_at: string
}

type TeamSectionsResponse = {
    sections: Section[]
}

export const useTeamAndBossSections = (bossId: string | undefined, teamId: string | undefined) => {
    const {url, headers, enabled} = useKpApi(`/teams/${teamId}/sections/boss/${bossId}`)
    return useQuery({
        queryKey: [`team_${teamId}_boss_${bossId}`],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<TeamSectionsResponse>)
    })
}

export type RaidPlan = {
    id: number
    content: Tab[]
    name: string
    boss: string
    raid: string
    sequence: string
    edit_id: string
    share_id: string
    user_id: number
    section_id: number
    created_at: string
    updated_at: string
}

export const useMyRaidplans = () => {
    const {url, headers, enabled } = useKpApi('/me/raidplans')
    return useQuery({
        queryKey: ["my_raidplans"],
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<RaidPlan[]>)
    })
}

export const useGetRaidplanById = (id: string, enabledOverride: boolean) => {
    const {url, headers } = useKpApi(`/raidplans/${id}`)
    return useQuery({
        queryKey: [`raidplan_${id}`],
        retry: 0,
        enabled: enabledOverride,
        queryFn: async () => {
            const res = await fetch(url, {
                method: "GET",
                headers
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data.error ?? "Failed to load raid plan")
            }
            return data as RaidPlan
        }
    })
}

type InviteLinkTeam = {
    id: string
    name: string
    region: string
    rio_url: string
    roles: null
    sections: null
    invite_links: null
}

type CreatedByUser = {
    id: number
    email: string
    name: string
    created_at: string
    first_login: boolean
    btag: string
    roles: null | []
}

type InviteLink = {
    id: number
    team_id: number
    team: InviteLinkTeam
    token_hash: string
    created_by_user: CreatedByUser
    expires_at: string
    revoked_at: string
    max_uses: number
    uses: number
    
}

export const useGetInviteLinkWithToken = (token: string) => {
    const { url, headers, enabled } = useKpApi(`/teams/invite?token=${token}`)
    return useQuery({
        queryKey: [`invite_link_${token}`],
        retry: 0,
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<InviteLink>)
    }) 
}

export const useGetTeamById = (teamId: number) => {
    const {url, headers, enabled} = useKpApi(`/teams/${teamId}`)
    return useQuery({
        queryKey: [`team_id_${teamId}`],
        retry: 0,
        enabled,
        queryFn: () => fetch(url, {
            method: "GET",
            headers
        }).then((res) => res.json() as Promise<Team>)
    })
}

type IconSearchResult = {
    spell_id: number,
    spell_name: string,
    filename: string
}

export type AssignmentNote = {
    id: number
    note: string
    boss_id: number
    team_id: number
    updated_at: string
}

// pollIntervalMs keeps refetching in the background at that cadence (used
// while the AssignmentsModal is open, so 20-30 concurrent viewers can be
// told a newer note exists instead of everyone needing to refresh the page)
// — pass false (the default) to fetch once like before.
export const useAssignmentNote = (
    teamId: string | undefined,
    bossId: string | undefined,
    pollIntervalMs: number | false = false,
) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/assignment-note/boss/${bossId}`)
    return useQuery({
        queryKey: [`assignment_note_team_${teamId}_boss_${bossId}`],
        enabled: enabled && !!teamId && !!bossId,
        refetchInterval: pollIntervalMs,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then(res => res.json() as Promise<{ assignment_note: AssignmentNote }>)
    })
}

export type BossLootItem = {
    id: number
    wow_item_id: number
    name: string
    icon_url: string
    item_level: number
    slot: string
    wished: boolean
    obtained: boolean
}

export type BossLoot = {
    items: BossLootItem[]
    priority: number | null
    bonus_rolls: number
    bonus_ids: string
}

export const useGetBossLoot = (teamId: number, bossId: number, characterId: number, difficulty: string) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/loot/boss/${bossId}?character_id=${characterId}`, ["difficulty", difficulty])
    return useQuery({
        queryKey: ["boss_loot", teamId, bossId, characterId, difficulty],
        enabled: enabled && characterId > 0,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ boss_loot: BossLoot }>)
            .then((data) => data.boss_loot)
    })
}

export type ItemWisher = {
    character_id: number
    obtained: boolean
}

export type BossRollOverviewItem = {
    id: number
    wow_item_id: number
    name: string
    icon_url: string
    wishers: ItemWisher[]
}

export type BossRollOverviewCharacterRoll = {
    character_id: number
    priority: number | null
    bonus_rolls: number
    pool_size: number
    done: boolean
}

export type BossRollOverview = {
    bonus_ids: string
    items: BossRollOverviewItem[]
    rolls: BossRollOverviewCharacterRoll[]
}

export const useGetBossRollOverview = (teamId: number, bossId: number, difficulty: string, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(`/teams/${teamId}/loot/boss/${bossId}/overview`, ["difficulty", difficulty])
    return useQuery({
        queryKey: ["boss_roll_overview", teamId, bossId, difficulty],
        enabled: enabled && kpEnabled && bossId > 0,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ boss_roll_overview: BossRollOverview }>)
            .then((data) => data.boss_roll_overview)
    })
}

export type RaidRollOverviewBossEntry = {
    boss_id: number
    rolls: BossRollOverviewCharacterRoll[]
}

export type RaidRollOverview = {
    bosses: RaidRollOverviewBossEntry[]
}

export const useGetRaidRollOverview = (teamId: number, difficulty: string, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(`/teams/${teamId}/loot/raid-overview`, ["difficulty", difficulty])
    return useQuery({
        queryKey: ["raid_roll_overview", teamId, difficulty],
        enabled: enabled && kpEnabled && teamId > 0,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ raid_roll_overview: RaidRollOverview }>)
            .then((data) => data.raid_roll_overview)
    })
}

export type LootItemSearchResult = {
    item_id: number
    wow_item_id: number
    name: string
    icon_url: string
    boss_id: number
    boss_name: string
}

export const useSearchLootItems = (teamId: number, query: string) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/loot/items/search`, ["q", query])
    const debouncedSearchTerm = useDebounce(query, 200)
    return useQuery({
        queryKey: ["loot_item_search", teamId, query],
        enabled: enabled && teamId > 0 && !!debouncedSearchTerm,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ items: LootItemSearchResult[] }>)
            .then((data) => data.items)
    })
}

export type ItemRollOverviewWisher = {
    character_id: number
    obtained: boolean
    priority: number | null
    bonus_rolls: number
    pool_size: number
}

export type ItemRollOverview = {
    bonus_ids: string
    wishers: ItemRollOverviewWisher[]
}

export const useGetItemRollOverview = (teamId: number, itemId: number, difficulty: string, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(`/teams/${teamId}/loot/items/${itemId}/overview`, ["difficulty", difficulty])
    return useQuery({
        queryKey: ["item_roll_overview", teamId, itemId, difficulty],
        enabled: enabled && kpEnabled && itemId > 0,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ item_roll_overview: ItemRollOverview }>)
            .then((data) => data.item_roll_overview)
    })
}

export type LootAuditLogEntry = {
    id: number
    event_type: string
    acting_user_btag: string
    character_id: number
    character_name: string
    boss_id: number
    boss_name: string
    difficulty: string
    item_id: number | null
    item_name: string | null
    value: number | null
    created_at: string
}

export type LootAuditLogFilters = {
    characterId?: number
    bossId?: number
    beforeId?: number
}

export const useGetLootAuditLog = (
    teamId: number,
    filters: LootAuditLogFilters,
    enabled = true,
) => {
    const params = new URLSearchParams()
    if (filters.characterId) params.set("character_id", String(filters.characterId))
    if (filters.bossId) params.set("boss_id", String(filters.bossId))
    if (filters.beforeId) params.set("before_id", String(filters.beforeId))
    const query = params.toString()
    const { url, headers, enabled: kpEnabled } = useKpApi(
        `/teams/${teamId}/loot/audit-log${query ? `?${query}` : ""}`,
    )
    return useQuery({
        queryKey: ["loot_audit_log", teamId, filters.characterId, filters.bossId, filters.beforeId],
        enabled: enabled && kpEnabled && teamId > 0,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ loot_audit_log: { entries: LootAuditLogEntry[]; has_more: boolean } }>)
            .then((data) => data.loot_audit_log)
    })
}

export type CharacterBossPriorityEntry = {
    boss_id: number
    priority: number
}

export const useGetCharacterBossPriorities = (
    teamId: number,
    characterId: number,
    difficulty: string,
    enabled = true,
) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(
        `/teams/${teamId}/loot/characters/${characterId}/priorities`,
        ["difficulty", difficulty],
    )
    return useQuery({
        queryKey: ["character_boss_priorities", teamId, characterId, difficulty],
        enabled: enabled && kpEnabled && characterId > 0,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ priorities: CharacterBossPriorityEntry[] }>)
            .then((data) => data.priorities)
    })
}

export type TierSlotEntry = {
    character_id: number
    slot: string
    source: string
}

export const useGetTeamTierSlots = (teamId: number, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(`/teams/${teamId}/loot/tier-tracker`)
    return useQuery({
        queryKey: ["team_tier_slots", teamId],
        enabled: enabled && kpEnabled,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ tier_slots: TierSlotEntry[] }>)
            .then((data) => data.tier_slots)
    })
}

export type TierSimEntry = {
    id: number
    season_id: number
    specialization_id: number
    specialization: SpecializationSummary & {
        armor_type: { id: number; name: string }
        class: { id: number; name: string; color: string; icon_url: string }
    }
    build_label: string
    score_0pc: number
    score_2pc: number
    score_4pc: number
    // Tier-transition comparison data — a second spreadsheet, only present
    // for seasons that follow another season in the same expansion. Run
    // under different sim settings than score_4pc, so score_4pc_new_tier is
    // its own figure, not a duplicate of score_4pc. null (not 0) when not
    // applicable/not entered yet, so it's never confused with a real
    // near-zero gain.
    score_4pc_prev_tier: number | null
    score_2pc_mixed: number | null
    score_4pc_new_tier: number | null
    updated_at: string
}

export const useGetTierSimData = (teamId: number, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(`/teams/${teamId}/loot/tier-sim`)
    return useQuery({
        queryKey: ["tier_sim_data", teamId],
        enabled: enabled && kpEnabled,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ tier_sim_entries: TierSimEntry[]; last_updated: string | null }>)
    })
}

export type TierSimRefreshConfig = {
    id: number
    current_tier_sheet_url: string
    // Blank means no transition data configured this season (either an
    // expansion's first season, or just not entered yet).
    transition_sheet_url: string
    last_refreshed_at: string | null
    updated_at: string
}

// Owner-only (backend enforces it too) — no reason to fetch this for
// members who can't act on it anyway.
export const useGetTierSimRefreshConfig = (teamId: number, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(`/teams/${teamId}/loot/tier-sim/refresh-config`)
    return useQuery({
        queryKey: ["tier_sim_refresh_config", teamId],
        enabled: enabled && kpEnabled,
        queryFn: async (): Promise<TierSimRefreshConfig> => {
            const res = await fetch(url, { method: "GET", headers })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error ?? "Failed to load tier sim data source")
            return data
        }
    })
}

export type BoeSale = {
    id: number
    team_id: number
    season_id: number
    season: { id: number; name: string }
    player_name: string
    item_name: string
    item_slot: string
    sale_price: number
    sold_to_player: boolean
    guild_cut: number
    player_cut: number
    created_by_user_id: number
    created_at: string
    updated_at: string
}

export type BoeTotals = {
    sale_price: number
    guild_cut: number
    player_cut: number
}

export const useGetBoeSales = (teamId: number, seasonId: number | null, enabled = true) => {
    const { url, headers, enabled: kpEnabled } = useKpApi(
        `/teams/${teamId}/boe`,
        seasonId ? ["season_id", String(seasonId)] : undefined,
    )
    return useQuery({
        queryKey: ["boe_sales", teamId, seasonId],
        enabled: enabled && kpEnabled,
        queryFn: () => fetch(url, { method: "GET", headers })
            .then((res) => res.json() as Promise<{ sales: BoeSale[]; totals: BoeTotals }>)
    })
}

export const useSearchIcons = (query: string) => {
    const {url, headers, enabled} = useKpApi(`/spells/search?q=${query}`)
    const debouncedSearchTerm = useDebounce(query, 200)
    return useQuery({
        queryKey: ['spell_query', query],
        enabled: enabled && !!debouncedSearchTerm,
        // retry: 0,
        queryFn: () => fetch(url, {
                method: "GET",
                headers,
                }).then((res) => res.json() as Promise<IconSearchResult[]>)
    })
}





// ── Guild progression overview ──────────────────────────────────────────

export type ProgressionDifficulty = "normal" | "heroic" | "mythic"

export type RankTriple = {
    world: number | null
    region: number | null
    realm: number | null
}

export type ProgressionBoss = {
    id: number
    name: string
    short_name: string
    icon_img_url: string
    // ISO time of the first kill on each difficulty, null if not killed.
    kills: Record<ProgressionDifficulty, string | null>
    // Pull stats from synced Warcraft Logs reports (heroic and mythic only).
    pulls?: Partial<Record<"heroic" | "mythic", PullStats>>
    // Warcraft Logs first-kill ranks. A null rank means outside the first
    // 1000 guilds of that list (Warcraft Logs serves no further).
    kill_ranks?: Partial<Record<"heroic" | "mythic", KillRank>>
}

export type KillRank = {
    world: number | null
    region: number | null
    realm: number | null
}

export type PullStats = {
    pulls: number
    kills: number
    // Pull number of the first kill; null while unkilled.
    pulls_to_kill: number | null
    first_kill_at: string | null
    // Lowest boss % remaining among wipes before the first kill.
    best_percent: number | null
    best_phase: number
    // Short label from the boss's phase description: "P3", "Int", "Main (2)".
    best_phase_label: string
    best_phase_name: string
    best_is_intermission: boolean
    time_spent_seconds: number
    last_pull_at: string
}

export type PullSyncStatus = {
    status: "never" | "syncing" | "ok" | "failed"
    last_synced_at: string | null
}

export type ProgressionRaid = {
    id: number
    name: string
    splash_img_url: string
    bosses: ProgressionBoss[]
    killed: Partial<Record<ProgressionDifficulty, number>>
}

export type TeamProgression = {
    status: "ok" | "not_configured"
    guild?: {
        name: string
        realm: string
        region: string
        raiderio_url: string
        wcl_url?: string
    }
    season_id: number
    season_name: string
    raids: ProgressionRaid[]
    raiderio_rankings: {
        label: string
        difficulties: Partial<Record<ProgressionDifficulty, RankTriple>>
    }[]
    wcl_rankings: {
        label: string
        progress: RankTriple | null
        speed: RankTriple | null
    }[]
    warnings: string[]
    fetched_at: string
    pull_sync?: PullSyncStatus
}

const fetchProgression = async (url: string, headers: Headers) => {
    const res = await fetch(url, { method: "GET", headers })
    if (!res.ok) throw new Error("Couldn't load progression")
    return (await res.json()) as TeamProgression
}

export const useTeamProgression = (teamId: number) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/progression`)
    return useQuery({
        queryKey: ["team_progression", teamId],
        enabled: enabled && teamId > 0,
        // The server caches for ~15 minutes; no point refetching sooner.
        staleTime: 5 * 60 * 1000,
        // While the server is syncing pulls from Warcraft Logs, check back
        // every few seconds so new numbers show up when it's done.
        refetchInterval: (query) =>
            query.state.data?.pull_sync?.status === "syncing" ? 4000 : false,
        queryFn: () => fetchProgression(url, headers),
    })
}

// Asks the server to skip its cache (it still refuses more than one
// refresh a minute per team) and swaps the result into the query cache.
export const useRefreshTeamProgression = (teamId: number) => {
    const queryClient = useQueryClient()
    const { url, headers } = useKpApi(`/teams/${teamId}/progression`, ["refresh", "1"])
    return useMutation({
        mutationFn: () => fetchProgression(url, headers),
        onSuccess: (data) => queryClient.setQueryData(["team_progression", teamId], data),
    })
}

// ── Guild data settings (Raider.IO link, Warcraft Logs team tag) ─────────

export type WCLGuildTag = { id: number; name: string }

export const useTeamWCLTags = (teamId: number, enabled: boolean) => {
    const { url, headers, enabled: authed } = useKpApi(`/teams/${teamId}/wcl/tags`)
    return useQuery({
        queryKey: ["team_wcl_tags", teamId],
        enabled: authed && enabled && teamId > 0,
        staleTime: 10 * 60 * 1000,
        retry: false,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (!res.ok) throw new Error("Couldn't load Warcraft Logs team tags")
            return (await res.json()) as { tags: WCLGuildTag[]; guild_found: boolean }
        },
    })
}

export const useUpdateTeamGuildLink = (teamId: number) => {
    const queryClient = useQueryClient()
    const { url, headers } = useKpApi(`/teams/${teamId}/guild-link`)
    return useMutation({
        mutationFn: async (payload: { rio_url: string; wcl_guild_tag_id: number }) => {
            const res = await fetch(url, {
                method: "PUT",
                headers,
                body: JSON.stringify(payload),
            })
            const body = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(body.error ?? "Failed to save guild settings")
            return body as { rio_url: string; wcl_guild_tag_id: number }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["team_progression", teamId] })
            queryClient.invalidateQueries({ queryKey: ["team_wcl_tags", teamId] })
        },
    })
}

// ── Boss pull history ────────────────────────────────────────────────────

export type BossPull = {
    number: number
    start_at: string
    duration_seconds: number
    kill: boolean
    // Encounter % remaining when the pull ended (0 on a kill).
    percent: number
    phase: number
    // Short label from the boss's phase description ("" for single-phase bosses).
    phase_label: string
    phase_name: string
    is_intermission: boolean
    item_level: number
    size: number
    wcl_url: string
}

export type BossNight = {
    start_at: string
    pulls: BossPull[]
    kills: number
    best_percent: number | null
}

export type BossPulls = {
    boss: { id: number; name: string; icon_img_url: string; raid_name: string }
    difficulty: "heroic" | "mythic"
    summary: PullStats
    nights: BossNight[]
    pull_sync: PullSyncStatus
}

export const useTeamBossPulls = (
    teamId: number,
    bossId: number,
    difficulty: "heroic" | "mythic",
) => {
    const { url, headers, enabled } = useKpApi(
        `/teams/${teamId}/bosses/${bossId}/pulls`,
        ["difficulty", difficulty],
    )
    return useQuery({
        queryKey: ["team_boss_pulls", teamId, bossId, difficulty],
        enabled: enabled && teamId > 0 && bossId > 0,
        staleTime: 60 * 1000,
        refetchInterval: (query) =>
            query.state.data?.pull_sync?.status === "syncing" ? 5000 : false,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (res.status === 404) throw new Error("not_found")
            if (!res.ok) throw new Error("Couldn't load pulls")
            return (await res.json()) as BossPulls
        },
    })
}

// ── Night reviews ────────────────────────────────────────────────────────

export type NightBossSummary = {
    boss_id: number
    name: string
    icon_img_url: string
    raid_name: string
    difficulty: "heroic" | "mythic"
    pulls: number
    kills: number
    best_percent: number | null
}

export type NightSummary = {
    // First pull's start, unix seconds. Used in the URL.
    id: number
    start_at: string
    end_at: string
    pulls: number
    kills: number
    combat_seconds: number
    bosses: NightBossSummary[]
}

export type ReviewDeath = {
    player: string
    class: string
    spec: string // Warcraft Logs icon name, e.g. "Mage-Frost"
    at_seconds: number
    ability_id: number
    ability_name: string
    ability_icon: string
    // Within a second of the pull's first death.
    first: boolean
}

export type ReviewPull = {
    number: number
    start_at: string
    duration_seconds: number
    kill: boolean
    percent: number
    phase: number
    // Short label from the boss's phase description ("" for single-phase bosses).
    phase_label: string
    phase_name: string
    is_intermission: boolean
    wcl_url: string
    deaths_loaded: boolean
    deaths: ReviewDeath[]
}

export type ReviewBoss = NightBossSummary & {
    pulls: ReviewPull[]
    first_death_abilities: { ability_id: number; name: string; icon: string; count: number }[]
    players: { player: string; class: string; spec: string; first_deaths: number; deaths: number }[]
    wipe_phases: { label: string; name: string; count: number }[]
}

export type NightDetail = Omit<NightSummary, "bosses"> & {
    bosses: ReviewBoss[]
    warnings: string[]
}

export const useTeamReviewNights = (teamId: number) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/reviews/nights`)
    return useQuery({
        queryKey: ["team_review_nights", teamId],
        enabled: enabled && teamId > 0,
        staleTime: 60 * 1000,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (!res.ok) throw new Error("Couldn't load raid nights")
            return (await res.json()) as { nights: NightSummary[]; pull_sync: PullSyncStatus }
        },
    })
}

export const useTeamReviewNight = (teamId: number, nightId: number) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/reviews/nights/${nightId}`)
    return useQuery({
        queryKey: ["team_review_night", teamId, nightId],
        enabled: enabled && teamId > 0 && nightId > 0,
        // Past nights don't change; deaths are stored once fetched.
        staleTime: 5 * 60 * 1000,
        retry: 1,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (res.status === 404) throw new Error("not_found")
            if (!res.ok) throw new Error("Couldn't load raid night")
            return (await res.json()) as NightDetail
        },
    })
}

// ── Player night reviews ─────────────────────────────────────────────────

export type PlayerRole = "tank" | "healer" | "dps"

export type NightPlayer = {
    name: string
    class: string
    spec: string
    role: PlayerRole
    pulls_present: number
    deaths: number
    first_deaths: number
}

export type PlayerReviewData = {
    player: { name: string; class: string; spec: string; role: PlayerRole; item_level: number }
    night_pulls: number
    pulls_present: number
    present_seconds: number
    alive_seconds: number
    deaths: number
    first_deaths: number
    // Share of time alive spent casting; null with under a minute alive.
    active_percent: number | null
    role_active_median: number | null
    pulls: {
        boss_id: number
        // Warcraft Logs encounter id.
        encounter_id: number
        boss_name: string
        boss_icon: string
        difficulty: "heroic" | "mythic"
        number: number
        duration_seconds: number
        kill: boolean
        percent: number
        present: boolean
        died_at_seconds: number | null
        death_ability: string
        death_icon: string
        first_death: boolean
        deaths: number
        wcl_url: string
    }[]
    damage_taken: {
        ability_id: number
        name: string
        icon: string
        per_pull: number
        role_median_per_pull: number
        role_players: number
    }[]
    interrupts: { ability_id: number; name: string; icon: string; yours: number; raid_total: number }[]
    dispels: { ability_id: number; name: string; icon: string; yours: number; raid_total: number }[]
    parses: {
        boss_name: string
        difficulty: "heroic" | "mythic"
        number: number
        metric: "dps" | "hps"
        rank_percent: number
        bracket_percent: number
        amount: number
        wcl_url: string
    }[]
    warnings: string[]
}

export const useNightPlayers = (teamId: number, nightId: number) => {
    const { url, headers, enabled } = useKpApi(`/teams/${teamId}/reviews/nights/${nightId}/players`)
    return useQuery({
        queryKey: ["team_night_players", teamId, nightId],
        enabled: enabled && teamId > 0 && nightId > 0,
        staleTime: 5 * 60 * 1000,
        retry: 1,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (res.status === 404) throw new Error("not_found")
            if (!res.ok) throw new Error("Couldn't load players")
            return (await res.json()) as { players: NightPlayer[]; me: string | null; warnings: string[] }
        },
    })
}

export const useNightPlayerReview = (teamId: number, nightId: number, name: string) => {
    const { url, headers, enabled } = useKpApi(
        `/teams/${teamId}/reviews/nights/${nightId}/players/${encodeURIComponent(name)}`,
    )
    return useQuery({
        queryKey: ["team_night_player", teamId, nightId, name],
        enabled: enabled && teamId > 0 && nightId > 0 && name !== "",
        staleTime: 5 * 60 * 1000,
        retry: 1,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (res.status === 404) throw new Error("not_found")
            if (!res.ok) throw new Error("Couldn't load player review")
            return (await res.json()) as PlayerReviewData
        },
    })
}

export type CooldownKind = "major" | "defensive"

export type CooldownSpell = {
    id: number
    name: string
    icon: string
    kind: CooldownKind
    cooldown_seconds: number
    // "top_logs": the typical gap between casts in top logs; "base": the listed cooldown.
    cooldown_source: "top_logs" | "base"
    charges: number
}

export type CooldownPhase = { label: string; name: string; intermission: boolean; start: number; end: number }

export type CooldownPull = {
    number: number
    duration_seconds: number
    kill: boolean
    percent: number
    phases: CooldownPhase[]
    died_at_seconds: number | null
    // Spell id -> cast times in seconds from the pull start.
    casts: Record<string, number[]>
    uses: Record<string, { used: number; possible: number }>
    // Defensives off cooldown when the player died.
    ready_at_death: number[]
    wcl_url: string
}

export type CooldownBenchmarkPlayer = {
    name: string
    server: string
    region: string
    amount: number
    item_level: number
    duration_seconds: number
    phases: CooldownPhase[]
    casts: Record<string, number[]>
    wcl_url: string
}

export type CooldownReviewData = {
    spec: string
    supported: boolean
    encounter_id: number
    boss_name: string
    difficulty: "heroic" | "mythic"
    metric: "dps" | "hps" | ""
    spells: CooldownSpell[]
    pulls: CooldownPull[]
    // Null when the top logs couldn't be loaded.
    benchmark: CooldownBenchmarkPlayer[] | null
    warnings: string[]
}

export const useNightPlayerCooldowns = (
    teamId: number,
    nightId: number,
    name: string,
    encounterId: number,
    difficulty: string,
) => {
    const { url, headers, enabled } = useKpApi(
        `/teams/${teamId}/reviews/nights/${nightId}/players/${encodeURIComponent(name)}/cooldowns?encounter=${encounterId}&difficulty=${difficulty}`,
    )
    return useQuery({
        queryKey: ["team_night_player_cooldowns", teamId, nightId, name, encounterId, difficulty],
        enabled: enabled && teamId > 0 && nightId > 0 && name !== "" && encounterId > 0,
        staleTime: 5 * 60 * 1000,
        retry: 1,
        queryFn: async () => {
            const res = await fetch(url, { method: "GET", headers })
            if (res.status === 404) throw new Error("not_found")
            if (!res.ok) throw new Error("Couldn't load cooldowns")
            return (await res.json()) as CooldownReviewData
        },
    })
}
