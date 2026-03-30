import { useAuth } from "@/_core/hooks/useAuth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { getLoginUrl } from "@/const";
import { useIsMobile } from "@/hooks/useMobile";
import {
  Award,
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  PanelLeft,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from './DashboardLayoutSkeleton';
import { Button } from "./ui/button";

type MenuItem = {
  icon: LucideIcon;
  label: string;
  path: string;
  roles?: Array<"admin" | "lecturer" | "student" | "user">;
};

const defaultMenuItems: MenuItem[] = [
  { icon: LayoutDashboard, label: "Overview", path: "/dashboard" },
  { icon: ClipboardList, label: "Exams", path: "/exams" },
  { icon: BarChart3, label: "Reports", path: "/reports", roles: ["lecturer", "admin"] },
  { icon: Award, label: "Results", path: "/results", roles: ["student"] },
  { icon: ShieldCheck, label: "Admin Panel", path: "/admin", roles: ["admin"] },
];

const SIDEBAR_WIDTH_KEY = "sidebar-width";
const DEFAULT_WIDTH = 280;
const MIN_WIDTH = 200;
const MAX_WIDTH = 480;

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { loading, user } = useAuth();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) {
    return <DashboardLayoutSkeleton />
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="flex flex-col items-center gap-8 p-8 max-w-md w-full">
          <div className="flex flex-col items-center gap-6">
            <h1 className="text-2xl font-semibold tracking-tight text-center">
              Sign in to continue
            </h1>
            <p className="text-sm text-muted-foreground text-center max-w-sm">
              Access to this dashboard requires authentication. Continue to launch the login flow.
            </p>
          </div>
          <Button
            onClick={() => {
              window.location.href = getLoginUrl();
            }}
            size="lg"
            className="w-full shadow-lg hover:shadow-xl transition-all"
          >
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-white/70 via-white/40 to-transparent blur-[90px]" />
        <div className="absolute -left-40 top-32 hidden h-64 w-64 rounded-full bg-gradient-to-br from-blue-200/70 via-purple-200/60 to-cyan-200/60 blur-3xl md:block" />
        <div className="absolute bottom-0 right-0 hidden h-72 w-72 rounded-full bg-gradient-to-br from-purple-300/50 via-pink-200/40 to-transparent blur-3xl lg:block" />
      </div>
      <SidebarProvider
        style={
          {
            "--sidebar-width": `${sidebarWidth}px`,
          } as CSSProperties
        }
      >
        <DashboardLayoutContent setSidebarWidth={setSidebarWidth}>
          {children}
        </DashboardLayoutContent>
      </SidebarProvider>
    </div>
  );
}

type DashboardLayoutContentProps = {
  children: React.ReactNode;
  setSidebarWidth: (width: number) => void;
};

function DashboardLayoutContent({
  children,
  setSidebarWidth,
}: DashboardLayoutContentProps) {
  const { user, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const normalizedLocation = location === "/" ? "/dashboard" : location;
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const menuItems = useMemo(() => {
    if (!user?.role) return defaultMenuItems;
    return defaultMenuItems.filter((item) => {
      if (!item.roles) return true;
      return item.roles.includes(user.role as any);
    });
  }, [user?.role]);
  const activeMenuItem = menuItems.find(item => item.path === normalizedLocation);
  const isMobile = useIsMobile();

  useEffect(() => {
    if (isCollapsed) {
      setIsResizing(false);
    }
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;

      const sidebarLeft = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const newWidth = e.clientX - sidebarLeft;
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
        setSidebarWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar
          variant="floating"
          collapsible="icon"
          className="border-r-0 [&_[data-slot='sidebar-container']]:px-4 [&_[data-slot='sidebar-container']]:pb-4 [&_[data-slot='sidebar-inner']]:rounded-3xl [&_[data-slot='sidebar-inner']]:border [&_[data-slot='sidebar-inner']]:border-white/60 [&_[data-slot='sidebar-inner']]:bg-white/80 [&_[data-slot='sidebar-inner']]:backdrop-blur-2xl [&_[data-slot='sidebar-inner']]:shadow-[0_30px_70px_-45px_rgba(15,23,42,0.75)] dark:[&_[data-slot='sidebar-inner']]:bg-slate-900/70"
          disableTransition={isResizing}
        >
          <SidebarHeader className="h-16 justify-center">
            <div className="flex items-center gap-3 px-2 transition-all w-full">
              <button
                onClick={toggleSidebar}
                className="h-8 w-8 flex items-center justify-center hover:bg-accent rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
                aria-label="Toggle navigation"
              >
                <PanelLeft className="h-4 w-4 text-muted-foreground" />
              </button>
              {!isCollapsed ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold tracking-tight truncate">
                    Navigation
                  </span>
                </div>
              ) : null}
            </div>
          </SidebarHeader>

          <SidebarContent className="gap-0">
            <SidebarMenu className="px-2 py-1">
              {menuItems.map(item => {
                const isActive = normalizedLocation === item.path;
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => setLocation(item.path)}
                      tooltip={item.label}
                      className={`h-10 transition-all font-normal`}
                    >
                      <item.icon
                        className={`h-4 w-4 ${isActive ? "text-primary" : ""}`}
                      />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarContent>

          <SidebarFooter className="p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-3 rounded-lg px-1 py-1 hover:bg-accent/50 transition-colors w-full text-left group-data-[collapsible=icon]:justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Avatar className="h-9 w-9 border shrink-0">
                    {user?.avatarUrl ? (
                      <AvatarImage src={user.avatarUrl} alt={user?.name ?? "Profile photo"} />
                    ) : null}
                    <AvatarFallback className="text-xs font-medium">
                      {user?.name?.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0 group-data-[collapsible=icon]:hidden">
                    <p className="text-sm font-medium truncate leading-none">
                      {user?.name || "-"}
                    </p>
                    <p className="text-xs text-muted-foreground truncate mt-1.5">
                      {user?.email || "-"}
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={logout}
                  className="cursor-pointer text-destructive focus:text-destructive"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>Sign out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarFooter>
        </Sidebar>
        <div
          className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/20 transition-colors ${isCollapsed ? "hidden" : ""}`}
          onMouseDown={() => {
            if (isCollapsed) return;
            setIsResizing(true);
          }}
          style={{ zIndex: 50 }}
        />
      </div>

      <SidebarInset className="relative flex min-h-screen flex-1 flex-col bg-transparent">
        <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-64 bg-gradient-to-b from-white/80 via-white/40 to-transparent" />

        {isMobile ? (
          <div className="flex h-16 items-center justify-between border-b border-white/40 bg-white/80 px-3 text-sm font-medium text-slate-700 shadow-[0_10px_40px_-35px_rgba(15,23,42,0.75)] backdrop-blur-xl sticky top-0 z-40">
            <div className="flex items-center gap-2">
              <SidebarTrigger className="h-9 w-9 rounded-full bg-white/90 shadow-sm" />
              <span>{activeMenuItem?.label ?? "Menu"}</span>
            </div>
            <span className="text-xs uppercase tracking-[0.2em] text-slate-500">Navigate</span>
          </div>
        ) : (
          <div className="sticky top-0 z-30 hidden border-b border-white/50 bg-white/80 px-8 py-5 shadow-[0_35px_80px_-60px_rgba(15,23,42,0.85)] backdrop-blur-xl md:flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.35em] text-slate-500">Workspace</p>
              <h1 className="text-2xl font-semibold text-slate-900">
                {activeMenuItem?.label ?? "Overview"}
              </h1>
              <p className="text-sm text-slate-500">
                {user?.role === "lecturer"
                  ? "Monitor live exams, submissions, and violations in one place."
                  : user?.role === "admin"
                    ? "Oversee institution-wide activity with a calm control surface."
                    : "Stay ready for upcoming exams and identity checks."}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden text-right text-xs text-slate-500 lg:flex flex-col">
                <span className="font-semibold text-slate-700">{user?.name}</span>
                <span>{user?.email}</span>
              </div>
              <Avatar className="h-11 w-11 border border-white/60 shadow-sm">
                {user?.avatarUrl ? (
                  <AvatarImage src={user.avatarUrl} alt={user?.name ?? "Profile photo"} />
                ) : null}
                <AvatarFallback className="text-base font-semibold">
                  {user?.name?.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </div>
          </div>
        )}

        <main className="flex-1 pb-10 pt-6">
          <div className="app-shell space-y-8">{children}</div>
        </main>
      </SidebarInset>
    </>
  );
}
