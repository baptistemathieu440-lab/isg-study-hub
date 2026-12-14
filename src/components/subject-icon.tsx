import {
  BookOpen, Briefcase, Calculator, ChartLine, Folder, Globe, GraduationCap,
  Landmark, Lightbulb, Megaphone, Scale, Users, type LucideIcon,
} from "lucide-react";
import { cn } from "./ui";

export const ICONS: Record<string, LucideIcon> = {
  book: BookOpen,
  briefcase: Briefcase,
  chart: ChartLine,
  scale: Scale,
  landmark: Landmark,
  calculator: Calculator,
  globe: Globe,
  megaphone: Megaphone,
  users: Users,
  lightbulb: Lightbulb,
  folder: Folder,
  graduation: GraduationCap,
};

export function SubjectIcon({
  icon,
  color,
  size = "md",
  className,
}: {
  icon: string;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Icon = ICONS[icon] ?? BookOpen;
  const dims = { sm: "h-6 w-6 rounded-md", md: "h-9 w-9 rounded-[10px]", lg: "h-12 w-12 rounded-[14px]" }[size];
  const iconDims = { sm: "h-3.5 w-3.5", md: "h-[18px] w-[18px]", lg: "h-6 w-6" }[size];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", dims, className)}
      style={{ backgroundColor: `${color}1f`, color }}
    >
      <Icon className={iconDims} strokeWidth={1.8} />
    </span>
  );
}
