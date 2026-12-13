import {
  Globe,
  Smartphone,
  Box,
  Cpu,
  Terminal,
  Gamepad2,
  Folder,
} from "lucide-react";
import { Project, types } from "@/lib/tracker";
const symbols = [Globe, Smartphone, Box, Cpu, Terminal, Gamepad2, Folder];
const colors = [
  "#205987",
  "#755297",
  "#984728",
  "#12695c",
  "#3d5489",
  "#494487",
  "#536276",
];
export function Mark({ p }: { p: Project }) {
  const n = types.indexOf(p.type),
    Icon = symbols[n] || Folder;
  return (
    <span
      className="mark"
      aria-hidden="true"
      style={{ background: colors[n] || colors[6] }}
    >
      <Icon />
    </span>
  );
}
