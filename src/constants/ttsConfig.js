/**
 * Default voice options used as a fallback when the remote voice list
 * cannot be loaded.
 */
export const voiceOptions = [
  { value: '', label: '请选择...' },
  { value: 'LAX音色-阿里', label: 'LAX音色-阿里' },
  { value: 'LS音色-阿里', label: 'LS音色-阿里' },
  { value: 'YD音色1-MinMax', label: 'YD音色1-MinMax' },
  { value: 'YD音色2-MinMax', label: 'YD音色2-MinMax' },
  { value: 'YY音色-MinMax', label: 'YY音色-MinMax' },
  { value: 'XL音色-MinMax', label: 'XL音色-MinMax' },
  { value: 'TT音色-MinMax', label: 'TT音色-MinMax' },
  { value: 'MD音色-MinMax', label: 'MD音色-MinMax' },
  { value: 'LS音色-MinMax', label: 'LS音色-MinMax' },
  { value: 'WW音色-MinMax', label: 'WW音色-MinMax' },
  { value: 'LAX音色-MinMax', label: 'LAX音色-MinMax' },
  { value: 'LX音色-MinMax', label: 'LX音色-MinMax' },
  { value: 'LYY音色-MinMax', label: 'LYY音色-MinMax' },
  { value: 'YZ音色-MinMax', label: 'YZ音色-MinMax' },
  { value: 'JJ音色-MinMax', label: 'JJ音色-MinMax' },
  { value: 'JY音色-MinMax', label: 'JY音色-MinMax' },
  { value: 'JY音色2-MinMax', label: 'JY音色2-MinMax' },
  { value: 'CXR音色-MinMax', label: 'CXR音色-MinMax' },
  { value: 'YY保险公众号音色-MinMax', label: 'YY保险公众号音色-MinMax' },
  { value: 'YY保险挂短音色-MinMax', label: 'YY保险挂短音色-MinMax' },
  { value: 'YY贷款公众号音色-MinMax', label: 'YY贷款公众号音色-MinMax' },
  { value: 'WW音色1-MinMax', label: 'WW音色1-MinMax' },
  { value: 'WW音色2-MinMax', label: 'WW音色2-MinMax' },
  { value: 'YD公众号音色1-MinMax', label: 'YD公众号音色1-MinMax' },
  { value: 'YD公众号音色2-MinMax', label: 'YD公众号音色2-MinMax' },
  { value: 'YD公众号音色3-MinMax', label: 'YD公众号音色3-MinMax' },
  { value: 'QLS音色-MinMax', label: 'QLS音色-MinMax' },
  { value: 'ZX音色-MinMax', label: 'ZX音色-MinMax' },
  { value: 'CY音色-MinMax', label: 'CY音色-MinMax' },
  { value: 'YD宠物贷音色-MinMax', label: 'YD宠物贷音色-MinMax' },
  { value: 'NL音色（男）-MinMax', label: 'NL音色（男）-MinMax' },
  { value: 'YY音色3-MinMax', label: 'YY音色3-MinMax' },
  { value: 'YD音色3-MinMax', label: 'YD音色3-MinMax' },
  { value: 'YD音色4-MinMax', label: 'YD音色4-MinMax' },
  { value: 'LYY音色3-MinMax', label: 'LYY音色3-MinMax' },
  { value: 'XL公众号音色-MinMax', label: 'XL公众号音色-MinMax' },
  { value: 'XL乐享借挂短音色-MinMax', label: 'XL乐享借挂短音色-MinMax' },
  { value: 'XL拍拍贷音色-MinMax', label: 'XL拍拍贷音色-MinMax' },
  { value: 'YD音色1-火山', label: 'YD音色1-火山' },
  { value: 'YD音色2-火山', label: 'YD音色2-火山' },
  { value: 'YY音色-火山', label: 'YY音色-火山' },
  { value: 'XL音色-火山', label: 'XL音色-火山' },
  { value: 'TT音色-火山', label: 'TT音色-火山' },
  { value: 'MD音色-火山', label: 'MD音色-火山' },
  { value: 'LS音色-火山', label: 'LS音色-火山' },
  { value: '清甜桃桃-火山', label: '清甜桃桃-火山' },
  { value: '软萌团子-火山', label: '软萌团子-火山' },
];

const VOICE_LIST_URL = 'http://192.168.23.176:6789/getRoleList';

/** Direct synthesize endpoint (bypasses any same-origin proxy). */
export const SYNTHESIZE_URL = 'http://192.168.23.176:6789/synthesize';

/**
 * Fetch the list of available voices from the remote role API.
 * Falls back to the local {@link voiceOptions} if the request fails.
 *
 * @returns {Promise<Array<{value: string, label: string}>>}
 */
export const fetchVoiceOptions = async () => {
  try {
    const response = await fetch(VOICE_LIST_URL);
    if (!response.ok) {
      throw new Error(`请求失败: ${response.status}`);
    }
    const result = await response.json();
    if (result.code !== '2000' || !Array.isArray(result.data)) {
      throw new Error(result.msg || '接口返回数据格式异常');
    }
    return [
      { value: '', label: '请选择...' },
      ...result.data.map(name => ({ value: name, label: name })),
    ];
  } catch (error) {
    console.warn('获取远程音色列表失败，使用本地默认列表:', error);
    return voiceOptions;
  }
};

export const speedOptions = [
  { value: '0.5', label: '0.5 (很慢)' },
  { value: '0.6', label: '0.6' },
  { value: '0.7', label: '0.7' },
  { value: '0.8', label: '0.8' },
  { value: '0.9', label: '0.9' },
  { value: '1.0', label: '1.0 (正常)' },
  { value: '1.1', label: '1.1' },
  { value: '1.2', label: '1.2' },
  { value: '1.3', label: '1.3' },
  { value: '1.4', label: '1.4' },
  { value: '1.5', label: '1.5 (很快)' },
];

export const volumeOptions = [
  { value: '0.5', label: '0.5 (较小)' },
  { value: '0.6', label: '0.6' },
  { value: '0.7', label: '0.7' },
  { value: '0.8', label: '0.8' },
  { value: '0.9', label: '0.9' },
  { value: '1.0', label: '1.0 (正常)' },
  { value: '1.1', label: '1.1' },
  { value: '1.2', label: '1.2' },
  { value: '1.3', label: '1.3' },
  { value: '1.4', label: '1.4' },
  { value: '1.5', label: '1.5 (较大)' },
];

export const pitchOptions = [
  { value: '0.1', label: '0.1 (较低)' },
  { value: '0.2', label: '0.2' },
  { value: '0.3', label: '0.3' },
  { value: '0.4', label: '0.4' },
  { value: '0.5', label: '0.5' },
  { value: '0.6', label: '0.6' },
  { value: '0.7', label: '0.7' },
  { value: '0.8', label: '0.8' },
  { value: '0.9', label: '0.9' },
  { value: '1.0', label: '1.0 (正常)' },
  { value: '1.1', label: '1.1' },
  { value: '1.2', label: '1.2' },
  { value: '1.3', label: '1.3' },
  { value: '1.4', label: '1.4' },
  { value: '1.5', label: '1.5' },
  { value: '1.6', label: '1.6' },
  { value: '1.7', label: '1.7' },
  { value: '1.8', label: '1.8' },
  { value: '1.9', label: '1.9' },
  { value: '2.0', label: '2.0 (较高)' },
];

export const sampleRateOptions = [
  { value: '8000', label: '8000 Hz' },
  { value: '16000', label: '16000 Hz' },
  { value: '22050', label: '22050 Hz' },
  { value: '24000', label: '24000 Hz' },
  { value: '32000', label: '32000 Hz' },
  { value: '44100', label: '44100 Hz' },
];

export const contentLeft = `额，XXX。呃，XXX。嗯，XXX
嗯XXX。啊XXX。哎XXX。XXX嘛。XXX哈。XXX啊。XXX呀。
这个XXX。那XXX。这个XXX。它这个XXX。那就XXX。
XXX的话XXX。XXX的。XXX啦。
XXX的话，XXX呢，
然后XXX。也就是XXX。那也XXX。您看XXX。另外XXX。然后的话XXX。
XXX好吧。XXX好嘛。XXX的哈。
那这个XXX还是XXX。就XXX也XXX。那XXX也XXX。`;

export const contentRight1 = `
如，银行的行，避免读成行走的行，直接改成“银航”
`;

export const contentRight2 = `
那这个。然后呢。接下来。接下来的话。嗯然后就是。它这个。的那个。呃这个。再加上。
`;

export const contentRight3 = `
1、加强语气：“”《》【】、、、！
2、避免合成断词断错，可以用引号或括号把某些词圈到一起：“” '' <>《》（）【】
3、让断句更合理：用对逗号句号
`;
