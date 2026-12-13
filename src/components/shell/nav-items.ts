import type { Href } from 'expo-router';
import type { IconName } from '../icon';

export type NavItem = { href: Href & string; label: string; icon: IconName };

const mainTabs = ['/', '/preferences', '/schedule', '/circulation'];
const maxTabs = 5;

// The pages each visitor can reach, in rail order.
export function navItems({ hasPerson, member, signedIn, hasService }: { hasPerson: boolean; member: boolean; signedIn: boolean; hasService: boolean }): NavItem[] {
  const staff = hasPerson && !member;
  const items: (NavItem & { show: boolean })[] = [
    { href: '/', label: 'Home', icon: 'home', show: true },
    { href: '/catalog', label: 'Catalog & kits', icon: 'catalog', show: staff },
    { href: '/preferences', label: 'Preferences', icon: 'preferences', show: hasPerson },
    { href: '/schedule', label: 'Schedule', icon: 'schedule', show: hasPerson },
    { href: '/clubs', label: 'Clubs', icon: 'clubs', show: staff },
    { href: '/cycles', label: 'Cycles', icon: 'cycles', show: staff },
    { href: '/circulation', label: 'Circulation', icon: 'circulation', show: staff },
    { href: '/admin', label: 'Admin', icon: 'admin', show: signedIn || staff },
    { href: '/club-schedule', label: 'Club schedule', icon: 'share', show: hasService },
  ];
  return items.filter((item) => item.show).map(({ href, label, icon }) => ({ href, label, icon }));
}

// Phones show every page as a tab when they fit; otherwise the everyday pages stay and the rest move to More.
export function splitTabs(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  if (items.length <= maxTabs) return { tabs: items, more: [] };
  return { tabs: items.filter((item) => mainTabs.includes(item.href)), more: items.filter((item) => !mainTabs.includes(item.href)) };
}
