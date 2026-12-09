import type { Track } from "@lymo/schemas/doc";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import Animated, { FadeIn, LayoutAnimationConfig } from "react-native-reanimated";

import usePlaybackClock from "@/entities/deviceMedia/hooks/usePlaybackClock";
import useProcessLyrics from "@/entities/player/hooks/useProcessLyrics";
import useTimestampDelayInSeconds from "@/entities/player/hooks/useTimestampDelay";
import Intro from "@/entities/player/ui/Intro";
import Lyrics from "@/entities/player/ui/Lyrics";
import { LyricsFooter, type LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import Overview from "@/entities/player/ui/Overview";
import StoryInfo from "@/entities/player/ui/StoryInfo";
import StoryInfoSkeleton from "@/entities/player/ui/StoryInfo/StoryInfoSkeleton";
import type { PlayableStory } from "@/entities/story/utils/storyPresentation";
import useDominantColorQuery from "@/shared/hooks/useDominantColorQuery";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";
import mixColors from "@/shared/utils/mixColors";

import useIncreaseViews from "../../hooks/useIncreaseViews";
import useTracking from "../../hooks/useTracking";
import MoveToCurrent from "../MoveToCurrent";

import GenerationStatus, { type GenerationStatusProps } from "./GenerationStatus";
import HeaderConfig from "./HeaderConfig";
import PlaybackReactions from "./PlaybackReactions";
import { styles } from "./styles";

interface PlayerViewProps {
  track?: { id: string; data: Track };
  story?: PlayableStory;
  deviceMedia?: DeviceMedia;
  isCompleted?: boolean;
  overviewReady?: boolean;
  generation?: GenerationStatusProps;
}

export default function PlayerView({
  track,
  story,
  deviceMedia,
  isCompleted = true,
  overviewReady = isCompleted,
  generation,
}: PlayerViewProps) {
  const art = track?.data.albumArt?.trim() || deviceMedia?.albumArtBase64?.trim() || undefined;
  const { data: coverColor } = useDominantColorQuery(art);
  const headerBackgroundColor = useMemo(
    () => mixColors([coverColor ?? "#000000", "#000000CC"]),
    [coverColor]
  );

  const clock = usePlaybackClock(track ? deviceMedia?.sessionKey : undefined);
  const timestamp = clock === undefined ? undefined : clock.position / 1000;
  const delay = useTimestampDelayInSeconds(track?.id);
  const sections = useProcessLyrics({ story: story?.data, track: track?.data });
  const rows = useMemo<LyricRow[]>(
    () =>
      sections.flatMap((section, sectionIndex) =>
        section.lyrics.map((lyric, index) => ({
          lyric,
          sectionIndex,
          note: index === 0 ? section.note : null,
          facts: index === 0 ? section.facts : undefined,
          startsSection: index === 0,
        }))
      ),
    [sections]
  );
  const lyricTimestamp = timestamp === undefined ? -1 : timestamp + delay;
  const activeIndex = rows.findIndex(
    ({ lyric }) => lyric.start <= lyricTimestamp && lyricTimestamp < lyric.end
  );
  const activeSection = rows[activeIndex]?.sectionIndex;
  const tracking = useTracking<LyricRow>(activeIndex);
  useIncreaseViews(isCompleted ? story?.id : undefined);
  const reactionTime =
    isCompleted &&
    clock?.isPlaying &&
    timestamp !== undefined &&
    timestamp >= 0 &&
    timestamp < (track?.data.durationInSeconds ?? 0)
      ? timestamp
      : undefined;

  return (
    <>
      <View style={[styles.wrapper, { backgroundColor: coverColor }]}>
        <FlatList
          ref={tracking.listRef}
          style={styles.content}
          data={rows}
          keyExtractor={(_row, index) => String(index)}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          onScrollBeginDrag={tracking.handleDrag}
          onViewableItemsChanged={tracking.handleViewableItemsChanged}
          onScrollToIndexFailed={tracking.handleScrollToIndexFailed}
          ListHeaderComponent={
            <View style={styles.topContent}>
              <Intro
                title={track?.data.title ?? deviceMedia?.title}
                artists={track?.data.artists ?? (deviceMedia ? [deviceMedia.artist] : undefined)}
                album={track?.data.album ?? deviceMedia?.album}
                albumArt={art}
                coverColor={coverColor}
                publishedAt={track?.data.publishedAt}
              />
              {story ? (
                <Animated.View entering={FadeIn.duration(300)}>
                  <StoryInfo story={story} isCompleted={isCompleted} />
                </Animated.View>
              ) : (
                <StoryInfoSkeleton />
              )}
              <Overview
                overview={story?.data.overview}
                facts={story?.data.generation?.overview?.groundedFacts}
                ready={overviewReady}
              />
              {generation && <GenerationStatus {...generation} />}
            </View>
          }
          renderItem={({ item, index }) => (
            <Lyrics
              row={item}
              activeSection={activeSection === item.sectionIndex}
              activeLine={index === activeIndex}
            />
          )}
          ListFooterComponent={<LyricsFooter provider={story?.data.lyricsProvider} />}
        />
        <LayoutAnimationConfig skipEntering>
          {tracking.showMoveToCurrent && (
            <MoveToCurrent
              currentIsAbove={tracking.currentIsAbove}
              onPress={tracking.handleMoveToCurrent}
            />
          )}
          {story && clock && isCompleted && (
            <PlaybackReactions
              key={`${story.id}:${clock.sessionKey}:${clock.seekVersion}`}
              storyId={story.id}
              seconds={reactionTime}
            />
          )}
        </LayoutAnimationConfig>
      </View>
      <HeaderConfig backgroundColor={headerBackgroundColor} trackId={track?.id} />
    </>
  );
}
