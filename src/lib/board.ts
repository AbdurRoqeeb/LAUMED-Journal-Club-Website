import { useMemo } from 'react';
import { ABOUT_INFO } from '../data/clubData';
import { useRows } from './content';

type Exec = (typeof ABOUT_INFO.executiveTeam)[number] & { photoUrl?: string };
type Consultant = (typeof ABOUT_INFO.boardOfConsultants)[number] & { photoUrl?: string };

interface BoardRow {
  section: 'executive' | 'consultant';
  name: string;
  role: string;
  bio: string | null;
  photo_url: string | null;
  details: Record<string, unknown> | null;
}

// Photo links end up in img src, so only allow web addresses or paths on this site
const safeImg = (u: string | null) => (u && /^(https?:\/\/|\/(?!\/))/i.test(u) ? u : undefined);

export function useBoard() {
  const { rows, live } = useRows<BoardRow>('editorial_board', [], {
    select: 'section, name, role, bio, photo_url, details',
    orderBy: 'sort_order',
  });

  return useMemo(() => {
    if (!live) {
      return {
        executive: ABOUT_INFO.executiveTeam as Exec[],
        consultants: ABOUT_INFO.boardOfConsultants as Consultant[],
      };
    }
    const executive = rows
      .filter((r) => r.section === 'executive')
      .map(
        (r) =>
          ({ ...(r.details ?? {}), name: r.name, role: r.role, photoUrl: safeImg(r.photo_url) }) as unknown as Exec
      );
    const consultants = rows
      .filter((r) => r.section === 'consultant')
      .map(
        (r) =>
          ({
            ...(r.details ?? {}),
            name: r.name,
            title: r.role || undefined,
            ...(r.bio ? { bio: r.bio } : {}),
            photoUrl: safeImg(r.photo_url),
          }) as unknown as Consultant
      );
    return { executive, consultants };
  }, [rows, live]);
}