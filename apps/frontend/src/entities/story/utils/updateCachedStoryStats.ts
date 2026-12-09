import type { BaseStoryFields } from "@lymo/schemas/doc";
import type { QueryClient } from "@tanstack/react-query";

type StoryWithStats = { id: string; data: BaseStoryFields };

export default function updateCachedStoryStats(
  client: QueryClient,
  storyId: string,
  stats: Partial<BaseStoryFields["stats"]>
) {
  const update = (story?: StoryWithStats | null) => {
    if (!story || story.id !== storyId) return story;
    return { ...story, data: { ...story.data, stats: { ...story.data.stats, ...stats } } };
  };
  client.setQueriesData<StoryWithStats | null>({ queryKey: ["story"] }, update);
  client.setQueriesData<StoryWithStats | null>({ queryKey: ["request-story"] }, update);
}
