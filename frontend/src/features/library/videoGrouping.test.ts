import { describe, expect, it } from 'vitest';

import type { Video } from '../../types/domain';
import { groupSidebarVideos } from './VideoListSidebar';

function makeVideo(overrides: Partial<Video>): Video {
  return {
    id: 'vid-1',
    filename: 'clip.mp4',
    video_url: 'https://example.com/clip.mp4',
    duration_seconds: 15,
    status: 'uploaded',
    group_id: null,
    group_name: null,
    part_number: null,
    total_parts: null,
    created_at: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

describe('groupSidebarVideos', () => {
  it('groups multi-part videos sorted by part_number alongside standalone clips', () => {
    const videos: Video[] = [
      makeVideo({
        id: 'p2',
        filename: 'harbour (Part 2/2).mp4',
        group_id: 'grp-1',
        group_name: 'harbour.mp4',
        part_number: 2,
        total_parts: 2,
      }),
      makeVideo({
        id: 'solo',
        filename: 'open-water.mp4',
      }),
      makeVideo({
        id: 'p1',
        filename: 'harbour (Part 1/2).mp4',
        group_id: 'grp-1',
        group_name: 'harbour.mp4',
        part_number: 1,
        total_parts: 2,
      }),
    ];

    const entries = groupSidebarVideos(videos);

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      type: 'group',
      groupId: 'grp-1',
      groupName: 'harbour.mp4',
    });
    if (entries[0].type === 'group') {
      expect(entries[0].parts.map((p) => p.id)).toEqual(['p1', 'p2']);
    }
    expect(entries[1]).toMatchObject({
      type: 'single',
      video: { id: 'solo' },
    });
  });

  it('unwraps a group into a single card when only one part remains', () => {
    const videos: Video[] = [
      makeVideo({
        id: 'p1-only',
        filename: 'windfarm (Part 1/2).mp4',
        group_id: 'grp-2',
        group_name: 'windfarm.mp4',
        part_number: 1,
        total_parts: 2,
      }),
    ];

    const entries = groupSidebarVideos(videos);

    expect(entries).toEqual([{ type: 'single', video: videos[0] }]);
  });
});
