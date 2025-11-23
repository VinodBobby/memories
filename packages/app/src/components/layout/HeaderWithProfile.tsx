'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';

interface HeaderWithProfileProps {
  title?: string;
  showBackButton?: boolean;
  onBackClick?: () => void;
}

export default function HeaderWithProfile({ title, showBackButton = false, onBackClick }: HeaderWithProfileProps) {
  const router = useRouter();
  const auth = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [user, setUser] = useState<{ email?: string; name?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        setIsLoading(true);
        const { data } = await auth.auth.getUser();
        if (data.user) {
          setUser({
            email: data.user.email || undefined,
            name: data.user.user_metadata?.full_name || data.user.email?.split('@')[0] || 'User',
          });
        }
      } catch (error) {
        console.error('Error fetching user:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchUser();
  }, [auth]);

  const handleLogout = async () => {
    setIsOpen(false);
    await auth.auth.signOut();
    router.push('/auth/login');
    router.refresh();
  };

  const getInitials = (name?: string, email?: string) => {
    if (name) {
      return name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
    }
    if (email) {
      return email[0].toUpperCase();
    }
    return 'U';
  };

  // Use fixed placeholder to prevent layout shift
  const displayInitials = isLoading ? 'U' : getInitials(user?.name, user?.email);

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-blue-200/50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between relative">
        <div className="flex items-center gap-3">
          {showBackButton && (
            <Button onClick={onBackClick} variant="ghost" size="icon" className="hover:bg-blue-100/50">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </Button>
          )}
          {!showBackButton && (
            <>
              <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-teal-500 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg">M</span>
              </div>
              <h1 className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-teal-500">
                Memories
              </h1>
            </>
          )}
          {title && <h2 className="text-xl font-semibold text-foreground ml-4">{title}</h2>}
        </div>

        <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full hover:bg-blue-100/50 w-9 h-9 flex-shrink-0">
              <Avatar className="w-9 h-9 flex-shrink-0">
                <AvatarImage src={undefined} alt="User" />
                <AvatarFallback className="bg-gradient-to-br from-blue-600 to-teal-500 text-white font-semibold text-sm">
                  {displayInitials}
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56" side="bottom" alignOffset={0}>
            <div className="flex items-center gap-3 p-3 h-[60px]">
              <Avatar className="w-10 h-10 flex-shrink-0">
                <AvatarImage src={undefined} alt="User" />
                <AvatarFallback className="bg-gradient-to-br from-blue-600 to-teal-500 text-white font-semibold">
                  {displayInitials}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col gap-1 min-w-0 flex-1 h-[36px] justify-center">
                <p className="text-sm font-semibold text-foreground truncate leading-tight">
                  {isLoading ? (
                    <span className="inline-block w-20 h-4 bg-muted rounded animate-pulse" />
                  ) : (
                    user?.name || 'User'
                  )}
                </p>
                <p className="text-xs text-foreground/60 truncate leading-tight">
                  {isLoading ? (
                    <span className="inline-block w-32 h-3 bg-muted rounded animate-pulse" />
                  ) : (
                    user?.email || ''
                  )}
                </p>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setIsOpen(false)} className="flex items-center gap-2 cursor-pointer">
              <Settings className="w-4 h-4" />
              <span>Settings</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleLogout}
              className="flex items-center gap-2 cursor-pointer text-red-600 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

