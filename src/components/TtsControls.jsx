import React from 'react';
import { Grid, FormControl, InputLabel, Select, MenuItem } from '@mui/material';
import { voiceOptions as defaultVoiceOptions, speedOptions, volumeOptions, pitchOptions, sampleRateOptions } from '../constants/ttsConfig';

/**
 * TtsControls Component
 *
 * Renders the configuration controls for Text-to-Speech synthesis,
 * including Voice, Speed, Volume, Pitch, and Text Split options.
 *
 * @param {Object} props
 * @param {string} props.voice - Selected voice value
 * @param {function} props.setVoice - Setter for voice
 * @param {Array<{value: string, label: string}>} [props.voiceOptions] - Available voice options
 * @param {string} props.speed - Selected speed value
 * @param {function} props.setSpeed - Setter for speed
 * @param {string} props.volume - Selected volume value
 * @param {function} props.setVolume - Setter for volume
 * @param {string} props.pitch - Selected pitch value
 * @param {function} props.setPitch - Setter for pitch
 * @param {string} props.sampleRate - Selected sample rate value
 * @param {function} props.setSampleRate - Setter for sample rate
 * @param {string} props.splitOption - Selected split option ('yes' or 'no')
 * @param {function} props.setSplitOption - Setter for split option
 */
const TtsControls = ({
  voice,
  setVoice,
  voiceOptions = defaultVoiceOptions,
  speed,
  setSpeed,
  volume,
  setVolume,
  pitch,
  setPitch,
  sampleRate,
  setSampleRate,
  splitOption,
  setSplitOption
}) => {
  return (
    <Grid container spacing={2} sx={{ mb: 3 }}>
      <Grid size={{ xs: 12, sm: 6, md: 4 }}>
        <FormControl fullWidth size="small">
          <InputLabel>音色选择 <span style={{ color: 'red' }}>[请勿选错]</span></InputLabel>
          <Select
            value={voice}
            label="音色选择 [请勿选错]"
            onChange={(e) => setVoice(e.target.value)}
          >
            {voiceOptions.map(opt => (
              <MenuItem key={opt.value} value={opt.value} disabled={opt.value === ''}>
                {opt.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 4 }}>
        <FormControl fullWidth size="small">
          <InputLabel>语速调节</InputLabel>
          <Select value={speed} label="语速调节" onChange={(e) => setSpeed(e.target.value)}>
            {speedOptions.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 4 }}>
        <FormControl fullWidth size="small">
          <InputLabel>音量控制</InputLabel>
          <Select value={volume} label="音量控制" onChange={(e) => setVolume(e.target.value)}>
            {volumeOptions.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 4 }}>
        <FormControl fullWidth size="small">
          <InputLabel>采样率</InputLabel>
          <Select value={sampleRate} label="采样率" onChange={(e) => setSampleRate(e.target.value)}>
            {sampleRateOptions.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 4 }}>
        <FormControl fullWidth size="small">
          <InputLabel>音调控制</InputLabel>
          <Select value={pitch} label="音调控制" onChange={(e) => setPitch(e.target.value)}>
            {pitchOptions.map(opt => (
              <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 4 }}>
        <FormControl fullWidth size="small">
          <InputLabel>文本分割</InputLabel>
          <Select value={splitOption} label="文本分割" onChange={(e) => setSplitOption(e.target.value)}>
            <MenuItem value="yes">是（将按句号/问号分片）</MenuItem>
            <MenuItem value="no">否（将整段合成）</MenuItem>
          </Select>
        </FormControl>
      </Grid>
    </Grid>
  );
};

export default TtsControls;
