import { type FC, useState } from "react";
import { Trophy } from "lucide-react";
import {
  useTeamWCLTags,
  useUpdateTeamGuildLink,
} from "../../api/queryHooks";
import Button from "../Button";

const RIO_GUILD_URL = /^https?:\/\/(www\.)?raider\.io\/guilds\/[a-z]+\/[^/]+\/[^/?#]+/i;

// Where the Progress page gets its data: the guild's Raider.IO page (kills
// and rankings) and its Warcraft Logs reports (pulls). Guilds that log
// several raid teams to one Warcraft Logs guild pick the team tag to count.
// Mount with key={team id} so the form resets when the team changes.
export const GuildDataSettings: FC<{
  teamId: number;
  rioUrl: string;
  wclGuildTagId: number;
  onSaved: () => void;
}> = ({ teamId, rioUrl, wclGuildTagId, onSaved }) => {
  const [url, setUrl] = useState(rioUrl);
  const [tagId, setTagId] = useState(wclGuildTagId);
  const [saved, setSaved] = useState(false);
  const save = useUpdateTeamGuildLink(teamId);

  const savedUrlValid = RIO_GUILD_URL.test(rioUrl);
  const urlChanged = url.trim() !== rioUrl.trim();
  const tags = useTeamWCLTags(teamId, savedUrlValid);

  const dirty = urlChanged || tagId !== wclGuildTagId;
  const urlLooksValid = RIO_GUILD_URL.test(url.trim());

  const onSave = () => {
    setSaved(false);
    save.mutate(
      // A different guild's tags don't apply to the new one.
      { rio_url: url.trim(), wcl_guild_tag_id: urlChanged ? 0 : tagId },
      {
        onSuccess: (res) => {
          setTagId(res.wcl_guild_tag_id);
          setSaved(true);
          onSaved();
        },
      },
    );
  };

  return (
    <div className="rounded-xl border bg-white border-slate-200 dark:bg-slate-900/50 dark:border-slate-800">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-500" />
          <h2 className="text-xl font-semibold font-montserrat text-slate-900 dark:text-white">
            Guild progression data
          </h2>
        </div>
        <p className="text-xs text-slate-500 max-w-lg">
          The Progress page reads kills and rankings from your guild's
          Raider.IO page, and pull counts from its public Warcraft Logs
          reports.
        </p>
      </div>

      <div className="p-4 flex flex-col gap-4 max-w-xl">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold font-montserrat text-slate-900 dark:text-white">
            Raider.IO guild link
          </span>
          <input
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setSaved(false);
            }}
            placeholder="https://raider.io/guilds/us/illidan/YourGuild"
            className="h-10 px-3 rounded-lg border text-sm bg-white border-slate-300 text-slate-900 dark:bg-slate-950 dark:border-slate-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
          {url.trim() !== "" && !urlLooksValid && (
            <span className="text-xs text-amber-600 dark:text-amber-400">
              Should look like https://raider.io/guilds/us/illidan/YourGuild
            </span>
          )}
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold font-montserrat text-slate-900 dark:text-white">
            Warcraft Logs team tag
          </span>
          <TagField
            savedUrlValid={savedUrlValid}
            urlChanged={urlChanged}
            isLoading={tags.isLoading}
            isError={tags.isError}
            guildFound={tags.data?.guild_found ?? false}
            tags={tags.data?.tags ?? []}
            tagId={tagId}
            onChange={(id) => {
              setTagId(id);
              setSaved(false);
            }}
          />
        </div>

        {save.isError && (
          <p className="text-sm text-red-600 dark:text-red-400">{save.error.message}</p>
        )}

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            onClick={onSave}
            disabled={!dirty || !urlLooksValid || save.isPending}
          >
            {save.isPending ? "Saving..." : "Save"}
          </Button>
          {saved && !dirty && (
            <span className="text-sm text-emerald-600 dark:text-emerald-400">Saved</span>
          )}
        </div>
      </div>
    </div>
  );
};

const hint = "text-xs text-slate-500 dark:text-slate-400";

const TagField: FC<{
  savedUrlValid: boolean;
  urlChanged: boolean;
  isLoading: boolean;
  isError: boolean;
  guildFound: boolean;
  tags: { id: number; name: string }[];
  tagId: number;
  onChange: (id: number) => void;
}> = ({ savedUrlValid, urlChanged, isLoading, isError, guildFound, tags, tagId, onChange }) => {
  if (!savedUrlValid || urlChanged) {
    return <p className={hint}>Save the guild link first, then choose a team tag here.</p>;
  }
  if (isLoading) {
    return <div className="h-10 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />;
  }
  if (isError) {
    return <p className={hint}>Couldn't reach Warcraft Logs. Try again shortly.</p>;
  }
  if (!guildFound) {
    return (
      <p className={hint}>
        Warcraft Logs has no guild by this name and realm, so pull counts
        can't be shown.
      </p>
    );
  }
  if (tags.length === 0) {
    return (
      <p className={hint}>
        Your guild doesn't use team tags on Warcraft Logs, so every report
        counts.
      </p>
    );
  }
  return (
    <>
      <select
        value={tagId}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-10 px-3 rounded-lg border text-sm bg-white border-slate-300 text-slate-900 dark:bg-slate-950 dark:border-slate-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
      >
        <option value={0}>All reports</option>
        {tags.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <p className={hint}>
        If several raid teams log to this guild, pick this team's tag so only
        its reports count.
      </p>
    </>
  );
};
