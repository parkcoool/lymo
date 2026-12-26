import type { Track } from "@lymo/schemas/doc";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { FlatList } from "react-native-gesture-handler";
import Animated, { FadeIn, LayoutAnimationConfig } from "react-native-reanimated";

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
import usePlaybackFrame from "../../hooks/usePlaybackFrame";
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
  const { frame, getReactionTime } = usePlaybackFrame(
    track ? deviceMedia?.sessionKey : undefined, rows, delay, track?.data.durationInSeconds ?? 0
  );
  const activeIndex = frame?.activeIndex ?? -1;
  const activeSection = rows[activeIndex]?.sectionIndex;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const noOverview = !story?.data.overview?.trim() && (overviewReady || generation?.requestFailed);
  const opening = noOverview ? "unavailable" : generation && !isCompleted && deviceMedia
    ? overviewReady ? "readable" : "waiting"
    : "none";
  const tracking = useTracking<LyricRow>(activeIndex, opening, settingsOpen);
  useIncreaseViews(isCompleted ? story?.id : undefined);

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
          onBegan={tracking.handleContactStart}
          onActivated={tracking.handleContactStart}
          onCancelled={tracking.handleContactEnd}
          onFailed={tracking.handleContactEnd}
          onEnded={tracking.handleContactEnd}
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
                onExpand={tracking.handleExpand}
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
          {story && frame && isCompleted && (
            <PlaybackReactions
              key={`${story.id}:${frame.sessionKey}:${frame.seekVersion}`}
              storyId={story.id}
              bucketIndex={frame.bucketIndex}
              getReactionTime={getReactionTime}
            />
          )}
        </LayoutAnimationConfig>
      </View>
      <HeaderConfig
        backgroundColor={headerBackgroundColor}
        trackId={track?.id}
        onSettingsChange={setSettingsOpen}
      />
    </>
  );
}
