// A tool's logo for the integrations section: the brand's SVG from Simple Icons (embedded in the
// page), or an initials badge in the brand's colour when no open icon exists.
import { LOGO_SRC } from "@/components/toolLogos";
const LOGO: Record<string, string> = {
  "Jira Cloud": "jira",
  GitHub: "github",
  "MongoDB Atlas": "mongodb",
  "SSI LiteLLM gateway": "claude",
  GitLab: "gitlab",
  Linear: "linear",
  Asana: "asana",
  Trello: "trello",
  ClickUp: "clickup",
  Gmail: "gmail",
  "Google Calendar": "googlecalendar",
  Clockify: "clockify",
};
const BADGE: Record<string, [string, string]> = {
  "Azure DevOps": ["Az", "#0078d4"],
  "Monday.com": ["Mo", "#ff3d57"],
  Slack: ["Sl", "#4a154b"],
  "Microsoft Teams": ["Te", "#6264a7"],
  Outlook: ["Ou", "#0078d4"],
  BambooHR: ["Ba", "#73c41d"],
  Workday: ["Wd", "#f38b00"],
  Tempo: ["Te", "#1d4ed8"],
  Harvest: ["Ha", "#fa5d00"],
};

export function ToolLogo({ name, size = 20 }: { name: string; size?: number }) {
  const slug = LOGO[name];
  if (slug)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={LOGO_SRC[slug]} alt="" width={size} height={size} className="shrink-0" style={{ width: size, height: size }} />;
  const [txt, bg] = BADGE[name] ?? [name.slice(0, 2), "#55627a"];
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded font-semibold text-white"
      style={{ width: size, height: size, background: bg, fontSize: Math.round(size * 0.45) }}
    >
      {txt}
    </span>
  );
}
