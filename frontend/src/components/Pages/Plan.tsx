import { useEffect, useMemo, useState, type FC } from "react";
import { RotateCw, AlertCircle, LoaderCircle } from "lucide-react";
import Planner from "../Planner/Planner";
import { useLocation } from "react-router-dom";
import {
  useRaidData,
  useUser,
  useRecentlyViewedPlans,
  useDocumentTitle,
  type RecentPlans,
  type PlanShallow,
} from "../../hooks";
import { getIdFromPathname } from "../../utils/idUtils";
import { useGetRaidplanById } from "../../api/queryHooks";
import { loadTabs, newPlanTab } from "../Planner/planModel";

const Plan: FC = () => {
  const [isPortrait, setIsPortrait] = useState(
    () => window.innerHeight > window.innerWidth && window.innerWidth < 1024,
  );

  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait)");
    const handler = () => setIsPortrait(mq.matches && window.innerWidth < 1024);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const location = useLocation();
  const raidData = useRaidData(location.pathname);
  const { isLoading: isUserLoading, user } = useUser();
  const { id, status } = getIdFromPathname(location.pathname);
  const { data, isLoading, error } = useGetRaidplanById(id, id !== "");
  useDocumentTitle("Raid Planner", raidData[0].raidName);

  const mode = !id ? "create" : status === "edit" ? "edit" : "view";

  const recentlyViewedPlans = useRecentlyViewedPlans(user);

  // Remember share links this user has opened, for the Plans page.
  useEffect(() => {
    if (status !== "share" || isUserLoading || !user || !data) return;
    const key = `user_${user.btag}_recent_plans`;
    const entry = {
      id: data.id,
      share_id: data.share_id,
      name: data.name,
      boss: data.boss,
      raid: data.raid,
      tabCount: data.content?.length,
      created_at: data.created_at,
      updated_at: data.updated_at,
      sequence: data.sequence,
    } as PlanShallow;
    if (Object.keys(recentlyViewedPlans).length === 0) {
      const plans: RecentPlans = { user_tag: user.btag, plans: [entry] };
      localStorage.setItem(key, JSON.stringify(plans));
      return;
    }
    if (!recentlyViewedPlans.plans.find((p) => p.id === data.id)) {
      const plans = [...recentlyViewedPlans.plans, entry].slice(-10);
      localStorage.setItem(key, JSON.stringify({ ...recentlyViewedPlans, plans }));
    }
  }, [status, isUserLoading, user, data, recentlyViewedPlans]);

  // Parse saved content once per load. loadTabs handles plans from any era:
  // it drops stored Konva refs, repairs shapes and resolves bosses by name.
  const initialTabs = useMemo(() => {
    const loaded = data ? loadTabs(data.content, raidData) : [];
    return loaded.length ? loaded : [newPlanTab(raidData)];
  }, [data, raidData]);

  if (isPortrait) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-8">
        <RotateCw className="w-14 h-14 text-cyan-400" />
        <div>
          <h2 className="font-montserrat font-bold text-white text-2xl mb-2">
            Rotate your device
          </h2>
          <p className="text-slate-400 text-sm font-montserrat">
            The Raid Planner requires landscape mode
          </p>
        </div>
      </div>
    );
  }

  if (id && isLoading) {
    return (
      <div className="flex h-[calc(100dvh-3rem)] items-center justify-center gap-3 text-slate-400 lg:h-dvh">
        <LoaderCircle className="h-5 w-5 animate-spin" />
        <span className="font-montserrat text-sm">Loading plan…</span>
      </div>
    );
  }

  // Without this, a failed/invalid share link silently fell through to the
  // default blank-plan state — a user could think they were looking at a
  // real saved plan when the fetch had actually failed.
  if (id && (error || !data)) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-8">
        <AlertCircle className="w-14 h-14 text-rose-400" />
        <div>
          <h2 className="font-montserrat font-bold text-white text-2xl mb-2">
            This Plan Couldn't Be Loaded
          </h2>
          <p className="text-slate-400 text-sm font-montserrat">
            It may have been deleted, or the link may be invalid.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Planner
      // Remount when a different plan loads (e.g. right after creating one).
      key={data?.id ?? "new"}
      initialTabs={initialTabs}
      initialName={data?.name ?? ""}
      raidData={raidData}
      mode={mode}
      plan={
        data
          ? {
              id: data.id,
              shareId: data.share_id,
              editId: data.edit_id,
              sequence: data.sequence,
              raid: data.raid,
            }
          : undefined
      }
    />
  );
};

export default Plan;
