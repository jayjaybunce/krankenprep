import { Fragment, type FC } from "react";
import { useCurrentExpansion } from "../api/queryHooks";
import { type Boss } from "../types/api/expansion";
import { useTeam } from "../hooks";
import { useLocation, useNavigate } from "react-router-dom";
import Tooltip from "./Tooltip";

export const BossSelectionV2: FC = () => {
  const { boss, setBoss } = useTeam();
  const { data: expData} =
    useCurrentExpansion();
  const location = useLocation()

  const navigate = useNavigate();


  const raids =
    expData
      ?.flatMap((exp) =>
        exp?.seasons
          ?.filter((s) => s?.is_current)
          ?.flatMap((s) =>
            s?.raids?.map((raid, i) => ({ raid, index: i })) ?? [],
          ) ?? [],
      )
      ?.sort((a, b) => a.raid.order - b.raid.order) ?? [];

  const handleSelect = (b: Boss) => {
    if (boss?.id === b.id) {
      setBoss(null);
      navigate("/prep", { replace: true });
    } else {
      setBoss(b);
      navigate(`/prep/${b.id}`, { replace: true });
    }
  };

  if (!location.pathname.includes("prep")) return null

  return (
    <div className='flex flex-col gap-1'>
      {raids.map((r,i) => {
        return r?.raid?.bosses?.map((b,idx) => {
          return (
            <Fragment key={idx + b.name}>
            <Tooltip content={b.name} side="right">
              <div
                onClick={() => handleSelect(b)}
                className={`p-1 w-10 h-8 border-2 rounded-md object-cover shrink-0 bg-center bg-cover cursor-pointer hover:border-cyan-400 transition-all duration-200 hover:scale-[1.02] ${boss?.id === b.id ? "border-cyan-400" : "border-transparent"}`}
                style={{
                  backgroundImage: `url(${b.icon_img_url})`,
                  backgroundSize: "125%"
                }}
              />
            </Tooltip>
            {i !== raids.length - 1 && r?.raid?.bosses && idx === r?.raid?.bosses?.length - 1 ? <div className="h-px bg-gray-300 my-2"></div> : null}
            </Fragment>
          )
        })
      })}
    </div>
  )
}
