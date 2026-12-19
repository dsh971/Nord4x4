/** The events the module sends to JavaScript. */
export type OtherAudioModuleEvents = {
  onHintChange: (params: OtherAudioHintChange) => void;
};

/** Sent when another app's audio starts or stops. */
export type OtherAudioHintChange = {
  isOtherAudioPlaying: boolean;
};
