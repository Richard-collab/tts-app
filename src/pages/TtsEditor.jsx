import { useState, useRef, useCallback, useEffect } from 'react';
import {
  MenuItem, Container, Paper, Typography, Box, Grid,
  Tabs, Tab, TextField, Button, LinearProgress, Alert,
  CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions,
  List, ListItem, ListItemText, ListItemButton, Divider, Checkbox, ListItemIcon, Fab,
  ToggleButton, ToggleButtonGroup, Chip, FormControlLabel, Switch, Menu, IconButton
} from '@mui/material';
import BoltIcon from '@mui/icons-material/Bolt';
import DownloadIcon from '@mui/icons-material/Download';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import KeyboardIcon from '@mui/icons-material/Keyboard';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardDoubleArrowDown';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import DescriptionIcon from '@mui/icons-material/Description';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import LoginIcon from '@mui/icons-material/Login';
import LogoutIcon from '@mui/icons-material/Logout';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ScienceIcon from '@mui/icons-material/Science';
import HistoryIcon from '@mui/icons-material/History';
import DeleteIcon from '@mui/icons-material/Delete';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PersonIcon from '@mui/icons-material/Person';
import KeyboardArrowLeftIcon from '@mui/icons-material/KeyboardArrowLeft';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import FindReplaceIcon from '@mui/icons-material/FindReplace';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import AudioGroup from '../components/AudioGroup';
import { fetchScripts, fetchScriptCorpus, uploadAudio, updateScriptText, lockScript, unlockScript, fetchRemoteAudio, verifyAudio, ALL_SCRIPT_STATUSES } from '../utils/baizeApi';
import { bufferToWave, mergeAudioSegments } from '../utils/audioUtils';
import { splitTextIntoSentences } from '../utils/textUtils';
import { logAction, ActionTypes } from '../utils/logger';
import { useWorkspacePersistence } from '../hooks/useWorkspacePersistence'
import { useBaizeAuth } from '../hooks/useBaizeAuth';
import { useUpdateNotification } from '../hooks/useUpdateNotification';
import CorpusSelectionDialog from '../components/CorpusSelectionDialog';
import ScriptSelectionDialog from '../components/ScriptSelectionDialog';
import UpdateNotificationDialog from '../components/UpdateNotificationDialog';
import TtsControls from '../components/TtsControls';
import { contentLeft, contentRight1, contentRight2, contentRight3, voiceOptions as defaultVoiceOptions, fetchVoiceOptions, SYNTHESIZE_URL } from '../constants/ttsConfig';
import { parseExcelFile, parseTSVContent } from '../utils/fileParser';
import { fetchWithRetry } from '../utils/networkUtils';
import { isQwenVoice, buildQwenSsml } from '../utils/ssmlUtils';
import { findMatchedCorpus, processCorpusData } from '../utils/corpusUtils';
import ParamDiffDialog from '../components/ParamDiffDialog';
import ChangelogDialog from '../components/ChangelogDialog';
import { pushSynthesisRecords, fetchLatestRecordsByScriptName } from '../utils/synthesisRecordApi';
import { fetchSourceScript } from '../utils/sourceScriptApi';
import { buildParamDiffs, buildVoiceConsistencyDiffs } from '../utils/paramCompareUtils';
import '../App.css';

// Concurrency helper
async function runWithConcurrency(tasks, limit) {
  const results = [];
  const executing = [];
  for (const task of tasks) {
    const p = task().then(result => {
      executing.splice(executing.indexOf(p), 1);
      return result;
    });
    results.push(p);
    executing.push(p);
    if (executing.length >= limit) {
      await Promise.race(executing);
    }
  }
  return Promise.all(results);
}

function TtsEditor() {
  // Form state
  const [voice, setVoice] = useState('');
  const [voiceOptions, setVoiceOptions] = useState(defaultVoiceOptions);
  const [speed, setSpeed] = useState('1.0');
  const [volume, setVolume] = useState('1.0');
  const [pitch, setPitch] = useState('1.0');
  const [sampleRate, setSampleRate] = useState('8000');
  const [splitOption, setSplitOption] = useState('no');
  const [tabValue, setTabValue] = useState(0);
  const [textInput, setTextInput] = useState('');
  const [fileName, setFileName] = useState('未选择文件');
  // Excel/粘贴导入结果：{ count, preview }，用于在导入标签页内直接显示解析反馈
  const [excelParseInfo, setExcelParseInfo] = useState(null);
  const [openPasteDialog, setOpenPasteDialog] = useState(false);
  const [pasteContent, setPasteContent] = useState('');
  const fileInputRef = useRef(null);
  const excelDataRef = useRef(null);
  // 标记是否有新导入的 Excel/粘贴数据未消费：新导入应优先于旧音频组
  const newImportRef = useRef(false);
  const baizeDataRef = useRef(null);

  // Baize API State
  const [scriptDialogOpen, setScriptDialogOpen] = useState(false);
  const [scriptList, setScriptList] = useState([]);
  const [scriptSearch, setScriptSearch] = useState('');
  const [isFetchingScripts, setIsFetchingScripts] = useState(false);
  // 话术状态筛选：默认全选六个状态，按所选状态向白泽拉取话术列表
  const [scriptStatusFilter, setScriptStatusFilter] = useState(ALL_SCRIPT_STATUSES);
  const [isUploading, setIsUploading] = useState(false);
  // 更新日志弹窗（右下角历史按钮入口）
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [anchorElUser, setAnchorElUser] = useState(null);
  const [isProgressExpanded, setIsProgressExpanded] = useState(true);

  // User Menu State
  // const [anchorElUser, setAnchorElUser] = useState(null);

  // Corpus Dialog State
  const [corpusDialogOpen, setCorpusDialogOpen] = useState(false);
  const [corpusList, setCorpusList] = useState([]);
  const [tempScript, setTempScript] = useState(null);

  // Validation State (Target Script)
  const [targetScript, setTargetScript] = useState(null);
  const [targetScriptCorpusList, setTargetScriptCorpusList] = useState([]);
  // const [isLinkingScript, setIsLinkingScript] = useState(false); // Deprecated: Mode flag
  const [scriptDialogMode, setScriptDialogMode] = useState(''); // 'import' | 'link' | 'batch_upload' | 'single_upload'
  const [selectedScript, setSelectedScript] = useState(null);
  const [syncTextEnabled, setSyncTextEnabled] = useState(true);

  // New State for Single Upload Workflow
  const [singleUploadGroupIndex, setSingleUploadGroupIndex] = useState(null);
  const [hasConfirmedSingleUploadScript, setHasConfirmedSingleUploadScript] = useState(false);
  const [uploadingGroupIndices, setUploadingGroupIndices] = useState(new Set());

  // Result Dialog State
  const [resultDialogOpen, setResultDialogOpen] = useState(false);
  const [resultDialogMessage, setResultDialogMessage] = useState('');

  // 源话术合成参数差异提示弹窗状态
  const [paramDiffDialogOpen, setParamDiffDialogOpen] = useState(false);
  const [paramDiffs, setParamDiffs] = useState([]);
  // 弹窗文案上下文：源话术参数差异 / 音色一致性 两种提醒共用同一个弹窗组件
  // logPrefix 用于确认/取消时拼接日志动作名（如 VOICE_CONSISTENCY_CONFIRM），logDetails 为随日志上报的明细
  const [paramDiffContext, setParamDiffContext] = useState({
    title: '合成参数差异提示',
    message: '检测到以下语料和源话术的合成参数存在差异，请注意甄别，无误后再上传。',
    sourceLabel: '源话术合成参数',
    currentLabel: '本次合成参数',
    logPrefix: 'PARAM_DIFF',
    logDetails: {}
  });
  // 差异弹窗确认/取消后待执行的动作：{ onConfirm: 继续上传, onCancel: 清理上传中标记 }
  const pendingUploadActionRef = useRef(null);

  // Progress state
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('准备生成音频...');
  const [message, setMessage] = useState({ text: '', type: '' });

  // 全局错误捕获：任何未处理的同步/异步报错都统一通过弹窗提示，避免被静默吞掉
  useEffect(() => {
    // 同步未捕获错误（如渲染、事件回调中的 throw）；忽略无 message 的资源加载失败（图片/音频 404 等）
    const handleWindowError = (event) => {
      if (!event.message) return;
      setMessage({ text: `页面出错: ${event.message || '未知错误'}`, type: 'error' });
    };
    // Promise 未处理的 reject（如遗漏 catch 的接口请求）
    const handleUnhandledRejection = (event) => {
      const reason = event.reason;
      const text = reason instanceof Error ? (reason.message || String(reason)) : String(reason ?? '未知错误');
      setMessage({ text: `操作失败: ${text}`, type: 'error' });
    };
    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);
  
  // Audio data
  const [audioGroups, setAudioGroups] = useState([]);
  const mergedAudiosRef = useRef({});

  // Batch Replace Dialog State
  const [replaceDialogOpen, setReplaceDialogOpen] = useState(false);
  const [replaceFind, setReplaceFind] = useState('');
  const [replaceWith, setReplaceWith] = useState('');

  // Workspace Persistence Hook
  const { workspaceInfo, clearWorkspace } = useWorkspacePersistence({
    audioGroups,
    textInput,
    targetScript,
    tabValue,
    setAudioGroups,
    setTextInput,
    setTargetScript,
    setTabValue,
    baizeDataRef,
    excelDataRef,
    setMessage // 工作区恢复/清空失败时弹窗提示
  });

  // Baize Auth Hook
  const {
    user,
    token,
    loginOpen,
    username: loginUsername,
    password: loginPassword,
    setUsername: setLoginUsername,
    setPassword: setLoginPassword,
    handleLoginOpen,
    handleLoginClose,
    handleLoginSubmit,
    handleLogout
  } = useBaizeAuth(setMessage);

  // Update Notification Hook
  const {
    isOpen: updateDialogOpen,
    handleClose: handleUpdateDialogClose,
    updateInfo
  } = useUpdateNotification();

  // Load voice options from the remote API on mount
  useEffect(() => {
    let cancelled = false;
    fetchVoiceOptions().then(options => {
      if (!cancelled) {
        setVoiceOptions(options);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 按所选状态拉取话术列表并更新弹窗数据；onError 用于调用方自定义失败处理（如清除上传中标记）
  const loadScriptsForDialog = useCallback(async (statuses, { onError } = {}) => {
    setIsFetchingScripts(true);
    try {
        const res = await fetchScripts(token, statuses);
        if (res.code === "2000" && Array.isArray(res.data)) {
            setScriptList(res.data);
        } else {
            throw new Error(res.msg || "获取话术列表失败");
        }
    } catch (error) {
        if (onError) {
            onError(error);
        } else {
            setMessage({ text: `获取话术列表失败: ${error.message}`, type: 'error' });
        }
    } finally {
        setIsFetchingScripts(false);
    }
  }, [token]);

  // 状态筛选防抖定时器：连续点击多个状态 chip 时合并为一次拉取
  const statusFetchTimerRef = useRef(null);

  // 话术状态筛选变化：更新选中状态，并防抖后按新状态重新拉取话术列表
  const handleScriptStatusFilterChange = (statuses) => {
    setScriptStatusFilter(statuses);
    clearTimeout(statusFetchTimerRef.current);
    statusFetchTimerRef.current = setTimeout(() => {
        loadScriptsForDialog(statuses);
    }, 300);
  };

  // Handler for linking script without importing content (context only)
  const handleLinkScript = useCallback(() => {
       if (!token) {
          setMessage({ text: '请先登录', type: 'error' });
          handleLoginOpen();
          return;
      }
      // setIsLinkingScript(true); // Replaced by mode
      setScriptDialogMode('link');
      if (targetScript) setSelectedScript(targetScript); // Pre-select if exists

      setScriptSearch('');
      setScriptDialogOpen(true);
      loadScriptsForDialog(scriptStatusFilter);
  }, [token, targetScript, handleLoginOpen, loadScriptsForDialog, scriptStatusFilter]);

  // Logout wrapper to close menu
  const handleLogoutWrapper = () => {
      handleLogout();
      setAnchorElUser(null);
  };

  // User Menu Handlers
  const handleOpenUserMenu = (event) => {
      setAnchorElUser(event.currentTarget);
  };
  const handleCloseUserMenu = () => {
      setAnchorElUser(null);
  };
  const handleClearWorkspace = () => {
      if (window.confirm("确定要删除当前工作区的所有数据吗？此操作不可撤销。")) {
          clearWorkspace();
          logAction(ActionTypes.CLEAR_WORKSPACE, 'User cleared workspace', 'success');
          setMessage({ text: '工作区已清空', type: 'success' });
      }
      handleCloseUserMenu();
  };


  // Baize Import Handlers
  const handleOpenScriptDialog = async () => {
      if (!token) {
          setMessage({ text: '请先登录', type: 'error' });
          handleLoginOpen();
          return;
      }

      setScriptDialogMode('import');
      if (targetScript) setSelectedScript(targetScript); // Optional: pre-select current if want to re-import

      setScriptSearch('');
      setScriptDialogOpen(true);
      await loadScriptsForDialog(scriptStatusFilter);
  };

  // Helper logic extracted from old handleScriptSelect, now used by Confirm
  const executeScriptSelectionAction = async (script, mode) => {
      setMessage({ text: `正在获取话术语料: ${script.scriptName}...`, type: '' });

      try {
          const res = await fetchScriptCorpus(token, script.id);
          // Handle response structure: { code: "2000", data: { scriptUnitContents: [] } }
          const corpusData = res?.data?.scriptUnitContents || res?.scriptUnitContents;

          if (corpusData && Array.isArray(corpusData)) {
              const preparedData = processCorpusData(corpusData);

              if (mode === 'link' || mode === 'batch_upload') {
                  // Only set target script for validation context
                  setTargetScript(script);
                  setTargetScriptCorpusList(preparedData);

                  if (mode === 'link') {
                     setMessage({ text: `已关联目标话术: ${script.scriptName}`, type: 'success' });
                  } else {
                     // batch_upload logic continues in its own flow
                  }
                  return preparedData; // Return for further use
              } else {
                  // Standard Import flow
                  setCorpusList(preparedData);
                  setTempScript(script);
                  // Auto-set target script as well for consistency
                  setTargetScript(script);
                  setTargetScriptCorpusList(preparedData);

                  setCorpusDialogOpen(true);
                  setMessage({ text: '', type: '' });

          logAction(ActionTypes.IMPORT_BAIZE, {
              scriptName: script.scriptName,
              scriptId: script.id,
              itemCount: preparedData.length
          }, 'info');

                  return preparedData;
              }
          } else {
              throw new Error("话术语料为空或格式不正确");
          }
      } catch (error) {
          setMessage({ text: `获取话术语料失败: ${error.message}`, type: 'error' });
          // setIsLinkingScript(false);
          throw error;
      }
  };

  const handleScriptSelect = (script) => {
      setSelectedScript(script);
  };

  const handleScriptDialogConfirm = async () => {
      if (!selectedScript) {
          setMessage({ text: '请选择一个话术', type: 'error' });
          return;
      }
      setScriptDialogOpen(false);

      // If script changed, reset the single upload confirmation flag
      if (targetScript && selectedScript.id !== targetScript.id) {
         setHasConfirmedSingleUploadScript(false);
      }

      if (scriptDialogMode === 'import' || scriptDialogMode === 'link') {
          await executeScriptSelectionAction(selectedScript, scriptDialogMode);
      } else if (scriptDialogMode === 'batch_upload') {
          try {
             const corpusList = await executeScriptSelectionAction(selectedScript, 'batch_upload');
             executeBatchUpload(selectedScript, corpusList);
          } catch (e) {
             console.error("Batch upload preparation failed", e);
          }
      } else if (scriptDialogMode === 'single_upload') {
          try {
              const corpusList = await executeScriptSelectionAction(selectedScript, 'batch_upload'); // Reuse 'batch_upload' mode logic to get data/link without extra side effects

              setHasConfirmedSingleUploadScript(true); // Mark as confirmed

              if (singleUploadGroupIndex !== null) {
                  executeSingleUpload(singleUploadGroupIndex, selectedScript, corpusList);
                  setSingleUploadGroupIndex(null);
              }
          } catch (e) {
              console.error("Single upload preparation failed", e);
              // Cleanup on error
              if (singleUploadGroupIndex !== null) {
                   setUploadingGroupIndices(prev => {
                      const newSet = new Set(prev);
                      newSet.delete(singleUploadGroupIndex);
                      return newSet;
                  });
                  setSingleUploadGroupIndex(null);
              }
          }
      }
  };

  const handleCorpusConfirm = async (selectedItems) => {
      setCorpusDialogOpen(false);
      setIsGenerating(true);
      setProgress(0);
      setStatus(`正在加载 ${selectedItems.length} 个语料音频...`);
      setMessage({ text: '', type: '' });
      setAudioGroups([]); // Clear existing

      const newGroups = [];
      let processedCount = 0;

      for (const item of selectedItems) {
          const group = {
              index: item.index,
              text: item.text,
              segments: [],
              baizeData: item.baizeData,
              baizeTargets: item.baizeTargets,
              checked: true,
              isUploaded: false
          };

          if (item.audioPath) {
              try {
                  const blob = await fetchRemoteAudio(item.audioPath);
                  const url = URL.createObjectURL(blob);
                  group.segments.push({
                      text: item.text,
                      blob: blob,
                      url: url,
                      played: false
                  });
              } catch (e) {
                  console.error(`Failed to load audio for ${item.index}`, e);
                  // Push text-only segment if audio load fails
                  group.segments.push({
                       text: item.text,
                       // error: `加载音频失败: ${e.message}` // Optional: showing error might clutter UI if many fail
                  });
              }
          } else {
              // No audio path, just text
              group.segments.push({
                  text: item.text
              });
          }

          newGroups.push(group);
          processedCount++;
          const percent = Math.round((processedCount / selectedItems.length) * 100);
          setProgress(percent);
          setStatus(`已加载 ${processedCount}/${selectedItems.length} 个语料...`);
      }

      baizeDataRef.current = selectedItems;
      setAudioGroups(newGroups);
      mergedAudiosRef.current = {}; // Reset merged cache

      setFileName(`已加载话术: ${tempScript.scriptName} (${selectedItems.length}条)`);
      setIsGenerating(false);
      setMessage({ text: `话术已加载 ${selectedItems.length} 条 (含音频预览)`, type: 'success' });
  };

  // 上传前与源话术比对合成参数：
  // 返回 true 表示直接继续上传；返回 false 表示已弹出差异提示，等待用户在弹窗中确认/取消
  // （确认后执行 onConfirm 继续上传，取消执行 onCancel 清理状态）。
  // 放行条件：无目标话术 / 话术无源话术（含接口未就绪）/ 源话术未被日志记录 / 无参数差异；
  // 校验过程出错一律放行，不阻塞上传。
  const checkParamDiffBeforeUpload = useCallback(async (activeScript, groupsToCheck, onConfirm, onCancel) => {
      try {
          if (!activeScript) return true;
          // 溯源表只记录话术名称，按名称查源话术、再按名称查源话术的合成参数日志
          const sourceScript = await fetchSourceScript(activeScript.scriptName);
          if (!sourceScript) return true;
          const sourceRecords = await fetchLatestRecordsByScriptName(sourceScript.scriptName);
          const diffs = buildParamDiffs(groupsToCheck, sourceRecords);
          if (diffs.length === 0) return true;
          // 随日志上报的明细：目标话术、源话术、差异语料数及逐项差异
          const logDetails = {
              scriptId: activeScript.id,
              scriptName: activeScript.scriptName,
              sourceScriptName: sourceScript.scriptName,
              diffCount: diffs.length,
              diffs
          };
          setParamDiffContext({
              title: '合成参数差异提示',
              message: '检测到以下语料和源话术的合成参数存在差异，请注意甄别，无误后再上传。',
              sourceLabel: '源话术合成参数',
              currentLabel: '本次合成参数',
              logPrefix: 'PARAM_DIFF',
              logDetails
          });
          // 上报「源话术参数差异」提醒触发日志，便于追溯谁被提醒过
          logAction(ActionTypes.PARAM_DIFF_WARN, logDetails, 'warning');
          setParamDiffs(diffs);
          pendingUploadActionRef.current = { onConfirm, onCancel };
          setParamDiffDialogOpen(true);
          return false;
      } catch (e) {
          console.warn('源话术合成参数比对失败，跳过校验:', e);
          return true;
      }
  }, []);

  // 上传前检查同一话术的音色一致性：
  // 基准音色优先取该话术「上传日志」中出现最多的音色；无历史日志时取本批次中出现最多的音色。
  // 本次待上传语料的音色与基准不同则弹窗提醒。出错一律放行，不阻塞上传。
  const checkVoiceConsistencyBeforeUpload = useCallback(async (activeScript, groupsToCheck, onConfirm, onCancel) => {
      try {
          if (!activeScript) return true;
          // 该话术自身的历史上传日志（按语料取最新一条）
          const ownRecords = await fetchLatestRecordsByScriptName(activeScript.scriptName);
          const { diffs, baseVoice, baseFromHistory } = buildVoiceConsistencyDiffs(groupsToCheck, ownRecords);
          if (diffs.length === 0) return true;
          // 随日志上报的明细：目标话术、基准音色及其来源（上传日志/本批次）、差异语料数及逐项差异
          const logDetails = {
              scriptId: activeScript.id,
              scriptName: activeScript.scriptName,
              baseVoice,
              baseFromHistory,
              diffCount: diffs.length,
              diffs
          };
          setParamDiffContext({
              title: '音色一致性提示',
              message: baseFromHistory
                  ? '检测到本次上传的音色与该话术上传日志中的音色不同，请注意甄别，无误后再上传。'
                  : '检测到本批次语料的音色不一致（存在多种音色），请注意甄别，无误后再上传。',
              sourceLabel: baseFromHistory ? '上传日志中的音色' : '本批次多数语料的音色',
              currentLabel: '本次音色',
              logPrefix: 'VOICE_CONSISTENCY',
              logDetails
          });
          // 上报「音色一致性」提醒触发日志，便于追溯谁被提醒过
          logAction(ActionTypes.VOICE_CONSISTENCY_WARN, logDetails, 'warning');
          setParamDiffs(diffs);
          pendingUploadActionRef.current = { onConfirm, onCancel };
          setParamDiffDialogOpen(true);
          return false;
      } catch (e) {
          console.warn('音色一致性检查失败，跳过校验:', e);
          return true;
      }
  }, []);

  // 差异弹窗「无误，继续上传」：执行暂存的继续动作
  const handleParamDiffConfirm = () => {
      setParamDiffDialogOpen(false);
      // 上报用户在提醒弹窗中选择了「继续上传」（音色一致性 / 参数差异 按 logPrefix 区分）
      if (paramDiffContext?.logPrefix) {
          logAction(ActionTypes[`${paramDiffContext.logPrefix}_CONFIRM`], paramDiffContext.logDetails || {}, 'info');
      }
      const action = pendingUploadActionRef.current;
      pendingUploadActionRef.current = null;
      if (action?.onConfirm) action.onConfirm();
  };

  // 差异弹窗「取消」：执行暂存的取消动作（如清理上传中标记）
  const handleParamDiffCancel = () => {
      setParamDiffDialogOpen(false);
      // 上报用户在提醒弹窗中选择了「取消上传」
      if (paramDiffContext?.logPrefix) {
          logAction(ActionTypes[`${paramDiffContext.logPrefix}_CANCEL`], paramDiffContext.logDetails || {}, 'info');
      }
      const action = pendingUploadActionRef.current;
      pendingUploadActionRef.current = null;
      if (action?.onCancel) action.onCancel();
  };

  // Core Logic for Single Upload (Extracted)
  const executeSingleUpload = useCallback(async (groupIndex, activeScript, activeCorpusList, { skipParamCheck = false, skipVoiceCheck = false } = {}) => {
      const group = audioGroups[groupIndex];
      if (!group) {
          setUploadingGroupIndices(prev => {
              const newSet = new Set(prev);
              newSet.delete(groupIndex);
              return newSet;
          });
          return;
      }

      const clearUploadingFlag = () => setUploadingGroupIndices(prev => {
          const newSet = new Set(prev);
          newSet.delete(groupIndex);
          return newSet;
      });

      // 第一道检查：同一话术音色一致性（与上传日志/本批次多数音色比对）；
      // 确认后带 skipVoiceCheck 重新进入，继续走源话术参数比对
      if (!skipVoiceCheck) {
          const shouldProceed = await checkVoiceConsistencyBeforeUpload(
              activeScript,
              [group],
              () => executeSingleUpload(groupIndex, activeScript, activeCorpusList, { skipVoiceCheck: true }),
              clearUploadingFlag
          );
          if (!shouldProceed) return;
      }

      // 第二道检查：上传前与源话术比对合成参数；有差异时弹窗，用户确认后带两个 skip 重新进入本函数
      if (!skipParamCheck) {
          const shouldProceed = await checkParamDiffBeforeUpload(
              activeScript,
              [group],
              () => executeSingleUpload(groupIndex, activeScript, activeCorpusList, { skipParamCheck: true, skipVoiceCheck: true }),
              clearUploadingFlag
          );
          if (!shouldProceed) return;
      }

      // Find matching corpus in target script
      const matchedCorpus = findMatchedCorpus(group, activeCorpusList);

      if (!matchedCorpus) {
          setMessage({ text: `无法上传: 当前语料名称 "${group.index}" (或ID/内容) 不在目标话术 "${activeScript.scriptName}" 中`, type: 'error' });
          setUploadingGroupIndices(prev => {
              const newSet = new Set(prev);
              newSet.delete(groupIndex);
              return newSet;
          });
          return;
      }

      // Try to merge if valid segments exist
      let mergedBlob = null;
      if (mergedAudiosRef.current[groupIndex]) {
          mergedBlob = mergedAudiosRef.current[groupIndex].blob;
      } else {
          const validSegments = group.segments.filter(seg => !seg.error);
          if (validSegments.length > 0) {
              try {
                  mergedBlob = await mergeAudioSegments(validSegments);
              } catch (e) {
                  console.error("Merge failed for upload", e);
              }
          }
      }

      if (!mergedBlob) {
          setMessage({ text: '没有可上传的音频数据', type: 'error' });
          setUploadingGroupIndices(prev => {
              const newSet = new Set(prev);
              newSet.delete(groupIndex);
              return newSet;
          });
          return;
      }

      setMessage({ text: `正在上传语料: ${group.index}...`, type: '' });

      try {
          // Unlock Script
          await lockScript(token, activeScript.id);

          const currentFullText = group.segments.map(s => s.text).join('');
          const originalText = matchedCorpus.text; // Use matched corpus text as original reference
          const isTextChanged = currentFullText.replace(/\s/g, '') !== originalText.replace(/\s/g, '');

          // Iterate over all targets
          const targets = matchedCorpus.baizeTargets || [matchedCorpus.baizeData];
          let successCount = 0;
          let failCount = 0;
          let locked = false;

          for (const target of targets) {
              const contentId = target.id;
              // Use specific corpus name if available, otherwise fallback to group index (which might be aggregated)
              // Handle potential property variations or missing data
              const originalData = target.originalData || {};
              let specificName = originalData.contentName || originalData.content_name || originalData.name;

              if (!specificName) {
                  console.warn('ContentName missing for target', target.id, target, 'falling back to group index');
                  // If group index contains '&' it might be an aggregated name like "A&B", which is bad for a single file upload
                  // But we don't have a better name.
                  specificName = group.index;
              }

              // Sanitize filename: replace invalid chars for safety, though we keep it simple
              // Ensure it ends with .wav
              const baseName = specificName.replace(/[<>:"/\\|?*]/g, '_');
              const filename = baseName.toLowerCase().endsWith('.wav') ? baseName : `${baseName}.wav`;

              console.log(`Uploading target ${target.id} with filename: ${filename}`);

              try {
                  const res = await uploadAudio(token, contentId, mergedBlob, filename);

                  if (res && res.code === "2000") {
                      if (isTextChanged && syncTextEnabled) {
                          const corpusId = target.corpusId;
                          await updateScriptText(token, contentId, corpusId, activeScript.id, currentFullText);
                      }
                      try {
                          await verifyAudio(token, contentId);
                      } catch (verifyError) {
                          console.error(`Verify audio failed for contentId ${contentId}`, verifyError);
                      }
                      successCount++;
                  } else if (res && (res.code === "666" || (res.msg && res.msg.includes('锁定')))) {
                      locked = true;
                      failCount++;
                  } else {
                      failCount++;
                  }
              } catch (e) {
                  console.error(`Single upload failed for target ${contentId}`, e);
                  if (e.message && e.message.includes('锁定')) locked = true;
                  failCount++;
              }
          }

          if (successCount > 0 && failCount === 0) {
               // Mark as uploaded
              setAudioGroups(prev => {
                  const updated = [...prev];
                  updated[groupIndex] = {
                    ...updated[groupIndex],
                    isUploaded: true,
                    hasUploadedHistory: true, // Mark history
                    baizeData: matchedCorpus.baizeData,
                    baizeTargets: matchedCorpus.baizeTargets // Persist targets
                  };
                  return updated;
              });

              logAction(ActionTypes.UPLOAD_SINGLE, {
                  groupName: group.index,
                  scriptId: activeScript.id,
                  targets: targets.length
              }, 'success');

              // 上传成功后记录合成参数日志（仅记录通过合成接口合成的语料，即有参数快照的组）
              if (group.synthParams) {
                  pushSynthesisRecords([{
                      scriptId: activeScript.id,
                      scriptName: activeScript.scriptName,
                      corpusName: group.index,
                      params: group.synthParams
                  }]);
              }

              setMessage({ text: `上传成功: ${group.index} (同步 ${targets.length} 个目标)`, type: 'success' });
          } else {
              const msg = locked ? '部分或全部语料被锁定' : '上传存在失败';
              setMessage({ text: `上传完成: 成功 ${successCount}/${targets.length}, 失败 ${failCount} (${msg})`, type: failCount > 0 ? 'warning' : 'success' });
          }

      } catch (error) {
          logAction(ActionTypes.UPLOAD_SINGLE, {
              groupName: group.index,
              error: error.message
          }, 'error');
          setMessage({ text: `上传出错: ${error.message}`, type: 'error' });
      } finally {
          // Remove from uploading set
          setUploadingGroupIndices(prev => {
              const newSet = new Set(prev);
              newSet.delete(groupIndex);
              return newSet;
          });

          // Lock Script
          try {
              await unlockScript(token, activeScript.id);
          } catch (e) {
              console.error("Lock failed", e);
          }
      }
  }, [audioGroups, token, syncTextEnabled, checkParamDiffBeforeUpload, checkVoiceConsistencyBeforeUpload]);

  // Single Group Upload Handler (UI Entry Point)
  const handleSingleGroupUpload = useCallback(async (groupIndex) => {
    if (!window.confirm('请确认是否已在白泽系统中保存画布？未保存可能导致数据丢失。')) {
        return;
    }

    if (!window.confirm('通过音频合成工具上传的音频，白泽系统内将不再要求验听，请确保上传正确。是否继续上传？')) {
        return;
    }

    if (!token) {
        setMessage({ text: '请先登录', type: 'error' });
        handleLoginOpen();
        return;
    }

    // Mark as uploading immediately
    setUploadingGroupIndices(prev => new Set(prev).add(groupIndex));

    // New Logic: Check if we need to confirm target script for single upload context
    // This happens if:
    // 1. No target script selected
    // 2. Target script selected but "Single Upload" not yet confirmed in this session (or since last script change)

    if (!targetScript || !hasConfirmedSingleUploadScript) {
        setSingleUploadGroupIndex(groupIndex);
        setScriptDialogMode('single_upload');
        if (targetScript) setSelectedScript(targetScript); // Pre-select

        // Open Dialog
        setScriptSearch('');
        setScriptDialogOpen(true);
        // 拉取失败时清除该组的上传中标记，避免界面卡在“上传中”状态
        await loadScriptsForDialog(scriptStatusFilter, {
            onError: () => {
                setUploadingGroupIndices(prev => {
                    const newSet = new Set(prev);
                    newSet.delete(groupIndex);
                    return newSet;
                });
            }
        });
        return;
    }

    // If confirmed, proceed immediately using current targetScript and list
    executeSingleUpload(groupIndex, targetScript, targetScriptCorpusList);

  }, [token, targetScript, hasConfirmedSingleUploadScript, targetScriptCorpusList, executeSingleUpload, loadScriptsForDialog, scriptStatusFilter]);

  const handleBatchUploadClick = async () => {
    if (!window.confirm('请确认是否已在白泽系统中保存画布？未保存可能导致数据丢失。')) {
        return;
    }

    if (!window.confirm('通过音频合成工具上传的音频，白泽系统内将不再要求验听，请确保上传正确。是否继续上传？')) {
        return;
    }

    if (!token) {
        setMessage({ text: '请先登录', type: 'error' });
        handleLoginOpen();
        return;
    }
    if (audioGroups.length === 0) {
        setMessage({ text: '没有可上传的语料', type: 'error' });
        return;
    }

    setScriptDialogMode('batch_upload');
    if (targetScript) setSelectedScript(targetScript); // Pre-select current target script

    // Always open dialog
    setScriptSearch('');
    setScriptDialogOpen(true);
    await loadScriptsForDialog(scriptStatusFilter);
  };

  // Core Batch Upload Logic (separated from UI handler)
  const executeBatchUpload = async (activeScript, activeCorpusList, { skipParamCheck = false, skipVoiceCheck = false } = {}) => {
    let successCount = 0;
    let failCount = 0;
    let lockedErrorOccurred = false;
    // 收集本次批量上传成功的语料合成参数记录，循环结束后一次性写入日志接口
    const synthesisLogRecords = [];

    const groupsToUpload = [];
    const skippedGroups = [];

    // Use passed corpus list for validation
    for (let i = 0; i < audioGroups.length; i++) {
        const group = audioGroups[i];
        if (group.checked === false) continue;

        const matchedCorpus = findMatchedCorpus(group, activeCorpusList);

        if (matchedCorpus) {
            groupsToUpload.push({ group, index: i, matchedCorpus });
        } else {
            skippedGroups.push(group.index);
        }
    }

    if (groupsToUpload.length === 0) {
         setMessage({ text: '没有与目标话术匹配的语料可上传 (请检查语料名称)', type: 'error' });
         return;
    }

    // 第一道检查：同一话术音色一致性（与上传日志/本批次多数音色比对）；
    // 确认后带 skipVoiceCheck 重新进入，继续走源话术参数比对
    if (!skipVoiceCheck) {
        const shouldProceed = await checkVoiceConsistencyBeforeUpload(
            activeScript,
            groupsToUpload.map(item => item.group),
            () => executeBatchUpload(activeScript, activeCorpusList, { skipVoiceCheck: true }),
            null // 批量上传此时尚未标记任何状态，取消无需清理
        );
        if (!shouldProceed) return;
    }

    // 第二道检查：上传前与源话术比对合成参数；有差异时弹窗，用户确认后带两个 skip 重新进入本函数
    if (!skipParamCheck) {
        const shouldProceed = await checkParamDiffBeforeUpload(
            activeScript,
            groupsToUpload.map(item => item.group),
            () => executeBatchUpload(activeScript, activeCorpusList, { skipParamCheck: true, skipVoiceCheck: true }),
            null // 批量上传此时尚未标记任何状态，取消无需清理
        );
        if (!shouldProceed) return;
    }

    if (skippedGroups.length > 0) {
        if (!window.confirm(`发现 ${skippedGroups.length} 个语料未在目标话术中找到，将跳过上传。\n是否继续上传剩下的 ${groupsToUpload.length} 个语料？`)) {
            return;
        }
    } else {
         if (!window.confirm(`确定要将 ${groupsToUpload.length} 个语料上传到系统 (ID: ${activeScript.id}) 吗？这将覆盖系统中的原有音频。`)) {
            return;
        }
    }

    setIsUploading(true);
    setMessage({ text: '正在解锁话术...', type: '' });

    try {
        await lockScript(token, activeScript.id);
    } catch (error) {
        setMessage({ text: `解锁话术失败: ${error.message}`, type: 'error' });
        setIsUploading(false);
        return;
    }

    setMessage({ text: '正在上传音频...', type: '' });

    try {
        for (const item of groupsToUpload) {
            const { group, index: i, matchedCorpus } = item;
            let mergedBlob = null;
            if (mergedAudiosRef.current[i]) {
                mergedBlob = mergedAudiosRef.current[i].blob;
            } else {
                const validSegments = group.segments.filter(seg => !seg.error);
                if (validSegments.length > 0) {
                    try {
                        mergedBlob = await mergeAudioSegments(validSegments);
                    } catch (e) {
                        console.error("Merge failed for upload", e);
                    }
                }
            }

            if (!mergedBlob) {
                console.warn(`Skipping group ${group.index}: No audio generated`);
                continue;
            }

            const currentFullText = group.segments.map(s => s.text).join('');
            const originalText = matchedCorpus.text;
            const isTextChanged = currentFullText.replace(/\s/g, '') !== originalText.replace(/\s/g, '');

            const targets = matchedCorpus.baizeTargets || [matchedCorpus.baizeData];
            let groupSuccess = 0;
            let groupFail = 0;

            for (const target of targets) {
                const contentId = target.id;
                try {
                    // Use specific corpus name if available, otherwise fallback to group index
                    const originalData = target.originalData || {};
                    let specificName = originalData.contentName || originalData.content_name || originalData.name;

                    if (!specificName) {
                         console.warn('ContentName missing for target', target.id, target, 'falling back to group index');
                         specificName = group.index;
                    }

                    const baseName = specificName.replace(/[<>:"/\\|?*]/g, '_');
                    const filename = baseName.toLowerCase().endsWith('.wav') ? baseName : `${baseName}.wav`;
                    const res = await uploadAudio(token, contentId, mergedBlob, filename);

                    if (res && (res.code === "666" || (res.msg && res.msg.includes('锁定')))) {
                        lockedErrorOccurred = true;
                        groupFail++;
                    } else if (res && res.code === "2000") {
                        if (isTextChanged && syncTextEnabled) {
                            const corpusId = target.corpusId;
                            await updateScriptText(token, contentId, corpusId, activeScript.id, currentFullText);
                        }
                        try {
                            await verifyAudio(token, contentId);
                        } catch (verifyError) {
                            console.error(`Verify audio failed for contentId ${contentId}`, verifyError);
                        }
                        groupSuccess++;
                    } else {
                        // throw new Error(res.msg || "上传失败"); // Don't throw inside loop
                        groupFail++;
                    }
                } catch (e) {
                    console.error(`Failed to upload for contentId ${contentId}`, e);
                    if (e.message && e.message.includes('锁定')) {
                        lockedErrorOccurred = true;
                    }
                    groupFail++;
                }
            }

            if (groupSuccess > 0 && groupFail === 0) {
                 setAudioGroups(prev => {
                    return prev.map((item, idx) => {
                        if (idx === i) {
                            return {
                              ...item,
                              isUploaded: true,
                              hasUploadedHistory: true,
                              baizeData: matchedCorpus.baizeData,
                              baizeTargets: matchedCorpus.baizeTargets
                            };
                        }
                        return item;
                    });
                });
                successCount++; // Count group success
                // 仅记录通过合成接口合成的语料（有参数快照的组）
                if (group.synthParams) {
                    synthesisLogRecords.push({
                        scriptId: activeScript.id,
                        scriptName: activeScript.scriptName,
                        corpusName: group.index,
                        params: group.synthParams
                    });
                }
            } else {
                failCount++;
            }
        }

        // 批量上传完成后，一次性追加所有成功语料的合成参数日志（fire-and-forget）
        pushSynthesisRecords(synthesisLogRecords);

        if (lockedErrorOccurred) {
            setResultDialogOpen(true);
            setResultDialogMessage("上传过程中发现部分语料被锁定，无法更新。请检查语料状态。");
        }

        const isWarning = failCount > 0 || lockedErrorOccurred;
        logAction(ActionTypes.UPLOAD_BATCH, {
            scriptId: activeScript.id,
            total: groupsToUpload.length,
            success: successCount,
            fail: failCount,
            locked: lockedErrorOccurred
        }, isWarning ? 'warning' : 'success');

        setMessage({
            text: `上传完成: 成功 ${successCount} 个, 失败 ${failCount} 个${lockedErrorOccurred ? ' (包含被锁定项目)' : ''}`,
            type: isWarning ? 'warning' : 'success'
        });

    } catch (error) {
        logAction(ActionTypes.UPLOAD_BATCH, { error: error.message }, 'error');
        setMessage({ text: `上传过程中断: ${error.message}`, type: 'error' });
    } finally {
        try {
             await unlockScript(token, activeScript.id);
        } catch (lockError) {
             console.error("Failed to lock script", lockError);
             const isError = failCount > 0 || lockedErrorOccurred;
             setMessage(prev => ({
                 text: prev.text + ` (注意: 话术锁定失败 - ${lockError.message})`,
                 type: isError ? 'error' : 'warning'
             }));
        }
        setIsUploading(false);
    }
  };

  // Generate single audio
  // For Qwen (千问) voices the text is wrapped in SSML (<speak rate pitch volume>)
  // per the Alibaba Cloud Model Studio SSML spec and sent to the backend in `text`;
  // sample_rate stays a request parameter (SSML has no sample-rate attribute).
  const generateSingleAudio = useCallback(async (text, voiceVal, speedVal, volumeVal, pitchVal, sampleRateVal) => {
    const requestText = isQwenVoice(voiceVal)
      ? buildQwenSsml(text, { speed: speedVal, volume: volumeVal, pitch: pitchVal })
      : text;
    const response = await fetchWithRetry(SYNTHESIZE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: requestText,
        spk_name: voiceVal,
        speed: speedVal,
        volume: volumeVal,
        pitch: pitchVal,
        sample_rate: Number(sampleRateVal)
      })
    }, 3, 1000);
    return await response.blob();
  }, []);

  // Handle file change
  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      setFileName(file.name);
      try {
        const data = await parseExcelFile(file);
        excelDataRef.current = data;
        newImportRef.current = true;
        setExcelParseInfo({ count: data.length, preview: data.slice(0, 5) });
        logAction(ActionTypes.IMPORT_EXCEL, { count: data.length, fileName: file.name }, 'success');
        setMessage({ text: `成功解析 ${data.length} 条数据，点击"开始逐个合成音频"生成`, type: 'success' });
      } catch (error) {
        logAction(ActionTypes.IMPORT_EXCEL, { error: error.message, fileName: file.name }, 'error');
        setMessage({ text: error.message, type: 'error' });
        excelDataRef.current = null;
        newImportRef.current = false;
        setExcelParseInfo(null);
      }
    } else {
      setFileName('未选择文件');
      excelDataRef.current = null;
      newImportRef.current = false;
      setExcelParseInfo(null);
    }
  };

  // Handle Paste Dialog
  const handleOpenPasteDialog = () => setOpenPasteDialog(true);

  const handleClosePasteDialog = () => {
    setOpenPasteDialog(false);
    setPasteContent('');
  };

  const handlePasteConfirm = () => {
    try {
      const validData = parseTSVContent(pasteContent);

      excelDataRef.current = validData;
      newImportRef.current = true;
      setExcelParseInfo({ count: validData.length, preview: validData.slice(0, 5) });
      setFileName('已从剪贴板导入数据');

      logAction(ActionTypes.IMPORT_PASTE, { count: validData.length }, 'success');

      setMessage({ text: `成功导入 ${validData.length} 条数据`, type: 'success' });
      handleClosePasteDialog();

    } catch (error) {
      // If error message is one of our custom ones, display it directly.
      // Otherwise prefix with "解析失败".
      // Since parseTSVContent throws specific friendly errors, we can just use error.message
      // However, to match previous behavior for unknown errors, we can check.
      // But simpler is to trust the utility.

      logAction(ActionTypes.IMPORT_PASTE, { error: error.message }, 'error');

      // We'll keep the UI consistent with the utility's error messages
      // If the utility throws "粘贴内容为空", we show that.
      setMessage({ text: error.message, type: 'error' });
    }
  };

  // Generate audio
  const handleSynthesize = async () => {
    if (!voice) {
      alert('请选择音色');
      setMessage({ text: '请选择音色', type: 'error' });
      return;
    }

    // 新增逻辑：文本输入区有文本且工作区非空时，
    // 先提示用户确认，确认后清空工作区，改用文本输入区的内容进行合成
    let forcedTextData = null;
    if (audioGroups.length > 0 && textInput.trim()) {
      // 弹出确认提示，明确告知用户工作区将被清空
      const confirmed = window.confirm(
        '检测到文本输入区已有内容，且当前工作区非空。\n点击"确定"将清空当前工作区，并合成文本输入区的内容；点击"取消"则中止本次合成。'
      );
      if (!confirmed) {
        // 用户取消：保留工作区，不执行合成
        return;
      }
      // 先将文本输入区的内容解析出来（清空工作区时文本框会被重置，需提前保存）
      const lines = textInput.trim().split('\n').filter(line => line.trim() !== '');
      if (lines.length === 0) {
        setMessage({ text: '没有有效的文本行', type: 'error' });
        return;
      }
      forcedTextData = lines.map((line, index) => ({ index: index + 1, text: line }));
      // 清空工作区（含 IndexedDB 中已保存的数据及文本输入框）
      await clearWorkspace();
      logAction(ActionTypes.CLEAR_WORKSPACE, '合成前因文本输入区有内容而清空工作区', 'success');
    }

    let data = [];
    if (forcedTextData) {
      // 用户已确认清空工作区：优先使用文本输入区的内容进行合成
      data = forcedTextData;
    } else if (tabValue === 1 && newImportRef.current && excelDataRef.current) {
      // 新导入的 Excel/粘贴数据优先于旧音频组（导入是用户的明确意图），
      // 消费后清除标记，后续再点生成则回到保留组内编辑的旧逻辑
      data = excelDataRef.current;
      newImportRef.current = false;
    } else if (audioGroups.length > 0) {
      // 已有音频组时，以组内当前内容为准（保留用户在音频组中做过的文本修改），
      // 并保留现有片段结构，避免按导入内容重新切分导致修改丢失
      data = audioGroups
        .filter(group => group.segments && group.segments.length > 0)
        .map((group, i) => ({
          index: group.index ?? i + 1,
          text: group.segments.map(s => s.text).join('') || group.text || '',
          baizeData: group.baizeData, // Preserve Baize metadata if present
          existingSegments: group.segments.map(s => s.text)
        }));
    } else if (tabValue === 2) { // Text tab
      const text = textInput.trim();
      if (!text) {
        setMessage({ text: '请输入文本', type: 'error' });
        return;
      }
      const lines = text.split('\n').filter(line => line.trim() !== '');
      if (lines.length === 0) {
        setMessage({ text: '没有有效的文本行', type: 'error' });
        return;
      }
      data = lines.map((line, index) => ({ index: index + 1, text: line }));
    } else if (tabValue === 1) { // Excel tab
      if (!excelDataRef.current) {
        setMessage({ text: '请选择Excel文件', type: 'error' });
        return;
      }
      data = excelDataRef.current;
    } else if (tabValue === 0) { // Baize tab
      if (!baizeDataRef.current) {
        setMessage({ text: '请先导入话术', type: 'error' });
        return;
      }
      data = baizeDataRef.current;
    }

    if (data.length === 0) {
      setMessage({ text: '没有有效的文本数据', type: 'error' });
      return;
    }

    setIsGenerating(true);
    setProgress(0);
    setStatus('准备生成音频...');
    setMessage({ text: '', type: '' });
    setAudioGroups([]);
    mergedAudiosRef.current = {};

    const shouldSplit = splitOption === 'yes';
    const isMinMax = voice.toLowerCase().includes('minmax');

    try {
      if (isMinMax) {
        // Parallel Logic for MinMax (limit 50)
        const initialGroups = [];
        let totalSegments = 0;

        // 1. Prepare structure
        data.forEach(item => {
           const segments = item.existingSegments && item.existingSegments.length
             ? item.existingSegments
             : (shouldSplit ? splitTextIntoSentences(item.text) : [item.text]);
           totalSegments += segments.length;

           initialGroups.push({
             index: item.index,
             text: item.text,
             baizeData: item.baizeData, // Preserve Baize metadata if present
             checked: true,
             isUploaded: false,
             // 本次合成参数快照：上传时写入日志接口、与源话术比对
             synthParams: { voice, speed, volume, pitch, sampleRate },
             segments: segments.map(segText => ({
               text: segText,
               loading: true, // Mark as loading
               played: false
             }))
           });
        });

        setAudioGroups(initialGroups);
        setStatus(`正在并行生成 ${totalSegments} 个音频片段...`);

        // 2. Create Tasks
        const tasks = [];
        let completedCount = 0;

        initialGroups.forEach((group, gIdx) => {
            group.segments.forEach((segment, sIdx) => {
                tasks.push(async () => {
                    try {
                        const blob = await generateSingleAudio(segment.text, voice, speed, volume, pitch, sampleRate);
                        const url = URL.createObjectURL(blob);

                        // Update state
                        setAudioGroups(prev => {
                            const updated = [...prev];
                            if (updated[gIdx] && updated[gIdx].segments[sIdx]) {
                                updated[gIdx].segments[sIdx] = {
                                    ...updated[gIdx].segments[sIdx],
                                    loading: false,
                                    blob,
                                    url
                                };
                            }
                            return updated;
                        });
                    } catch (error) {
                        setAudioGroups(prev => {
                            const updated = [...prev];
                             if (updated[gIdx] && updated[gIdx].segments[sIdx]) {
                                updated[gIdx].segments[sIdx] = {
                                    ...updated[gIdx].segments[sIdx],
                                    loading: false,
                                    error: error.message
                                };
                             }
                            return updated;
                        });
                    } finally {
                        completedCount++;
                        const percent = Math.round((completedCount / totalSegments) * 100);
                        setProgress(percent);
                        setStatus(`已生成 ${completedCount}/${totalSegments} 个音频片段...`);
                    }
                });
            });
        });

        // 3. Execute with limit
        await runWithConcurrency(tasks, 50);

      } else {
        // Existing Sequential Logic
        let totalSegments = 0;
        data.forEach(item => {
          const segments = item.existingSegments && item.existingSegments.length
            ? item.existingSegments
            : (shouldSplit ? splitTextIntoSentences(item.text) : [item.text]);
          totalSegments += segments.length;
        });

        let processedSegments = 0;
        const newAudioGroups = [];

        for (let groupIndex = 0; groupIndex < data.length; groupIndex++) {
            const item = data[groupIndex];
            const segments = item.existingSegments && item.existingSegments.length
              ? item.existingSegments
              : (shouldSplit ? splitTextIntoSentences(item.text) : [item.text]);

            const audioGroup = {
              index: item.index,
              text: item.text,
              segments: [],
              baizeData: item.baizeData, // Preserve Baize metadata if present
              checked: true, // Default to checked
              isUploaded: false, // Track upload status
              // 本次合成参数快照：上传时写入日志接口、与源话术比对
              synthParams: { voice, speed, volume, pitch, sampleRate }
            };

            for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex++) {
              const segmentText = segments[segmentIndex];
              setStatus(`正在生成第 ${processedSegments + 1} 个音频片段 (共 ${totalSegments} 个)...`);
              const percent = Math.round((processedSegments / totalSegments) * 100);
              setProgress(percent);

              try {
                const blob = await generateSingleAudio(segmentText, voice, speed, volume, pitch, sampleRate);
                const audioUrl = URL.createObjectURL(blob);
                audioGroup.segments.push({
                  text: segmentText,
                  blob,
                  url: audioUrl,
                  played: false
                });
              } catch (error) {
                audioGroup.segments.push({
                  text: segmentText,
                  error: error.message
                });
              }
              processedSegments++;
            }
            newAudioGroups.push(audioGroup);
            setAudioGroups([...newAudioGroups]);
        }
      }

      setProgress(100);
      setStatus('音频生成完成!');

      logAction(ActionTypes.SYNTHESIS_COMPLETE, {
          groupCount: data.length,
          voice,
          mode: isMinMax ? 'parallel' : 'sequential'
      }, 'success');

      setMessage({ text: '所有音频生成完成！', type: 'success' });
    } catch (error) {
      logAction(ActionTypes.SYNTHESIS_COMPLETE, { error: error.message }, 'error');
      setMessage({ text: `错误: ${error.message}`, type: 'error' });
    } finally {
      setIsGenerating(false);
    }
  };

  // Download all
  const handleDownloadAll = async () => {
    if (audioGroups.length === 0) {
      alert('没有可下载的音频文件');
      return;
    }

    setIsDownloading(true);
    setMessage({ text: '正在打包音频文件...', type: '' });

    try {
      const zip = new JSZip();
      
      for (let groupIndex = 0; groupIndex < audioGroups.length; groupIndex++) {
        if (!mergedAudiosRef.current[groupIndex]) {
          const validSegments = audioGroups[groupIndex].segments.filter(seg => !seg.error);
          if (validSegments.length > 0) {
            const mergedBlob = await mergeAudioSegments(validSegments);
            mergedAudiosRef.current[groupIndex] = { blob: mergedBlob };
          }
        }
        
        if (mergedAudiosRef.current[groupIndex]) {
          const originalAudioFileName = `${audioGroups[groupIndex].index}`;
          const audioFileNameList = originalAudioFileName.split('&');
          audioFileNameList.forEach((audioFileName) => {
            zip.file(`${audioFileName}.wav`, mergedAudiosRef.current[groupIndex].blob);
          });
        }
      }

      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, "完整音频文件.zip");
      logAction(ActionTypes.EXPORT_AUDIO, { size: content.size }, 'success');
      setMessage({ text: '音频文件打包下载完成！', type: 'success' });
    } catch (error) {
      logAction(ActionTypes.EXPORT_AUDIO, { error: error.message }, 'error');
      setMessage({ text: `打包失败: ${error.message}`, type: 'error' });
    } finally {
      setIsDownloading(false);
    }
  };

  // Export Excel
  const handleExportExcel = () => {
    if (audioGroups.length === 0) return;

    try {
      const data = audioGroups.map(group => ({
        '语料名称': group.index,
        '语料内容': group.segments.map(seg => seg.text).join('')
      }));

      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");

      const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
      saveAs(blob, "语料导出.xlsx");
      logAction(ActionTypes.EXPORT_EXCEL, { count: audioGroups.length }, 'success');
      setMessage({ text: 'Excel文件导出成功！', type: 'success' });
    } catch (error) {
      logAction(ActionTypes.EXPORT_EXCEL, { error: error.message }, 'error');
      setMessage({ text: `导出Excel失败: ${error.message}`, type: 'error' });
    }
  };

  // Toggle group check
  const handleToggleGroup = useCallback((groupIndex, isChecked) => {
    setAudioGroups(prev => {
      const updated = [...prev];
      if (updated[groupIndex]) {
        updated[groupIndex] = { ...updated[groupIndex], checked: isChecked };
      }
      return updated;
    });
  }, []);

  // Update segment callback
  const handleUpdateSegment = useCallback((groupIndex, segmentIndex, newData) => {
    setAudioGroups(prev => {
      const updated = [...prev];
      if (updated[groupIndex] && updated[groupIndex].segments[segmentIndex]) {
        const hasNewUrl = Object.hasOwn(newData, 'url');
        if (hasNewUrl && updated[groupIndex].segments[segmentIndex].url && newData.url !== updated[groupIndex].segments[segmentIndex].url) {
          URL.revokeObjectURL(updated[groupIndex].segments[segmentIndex].url);
        }

        // Handle recent flag: ensure mutual exclusion across ALL groups (entire page)
        if (Object.hasOwn(newData, 'recent') && newData.recent === true) {
          // First pass: clear recent flag from all segments in all groups
          for (let gIdx = 0; gIdx < updated.length; gIdx++) {
            for (let sIdx = 0; sIdx < updated[gIdx].segments.length; sIdx++) {
              if (updated[gIdx].segments[sIdx].recent) {
                updated[gIdx].segments[sIdx] = { ...updated[gIdx].segments[sIdx], recent: false };
              }
            }
          }
          // Then set the target segment's data including recent flag
          updated[groupIndex].segments[segmentIndex] = {
            ...updated[groupIndex].segments[segmentIndex],
            ...newData
          };
        } else {
          updated[groupIndex].segments[segmentIndex] = {
            ...updated[groupIndex].segments[segmentIndex],
            ...newData
          };
        }

        // Reset uploaded status if content changed (but keep history)
        if (Object.hasOwn(newData, 'text') || Object.hasOwn(newData, 'blob')) {
             updated[groupIndex].isUploaded = false;
        }

        if (hasNewUrl && mergedAudiosRef.current[groupIndex]) {
          delete mergedAudiosRef.current[groupIndex];
        }
      }
      return updated;
    });
  }, []);

  // Delete segment callback
  const handleDeleteSegment = useCallback((groupIndex, segmentIndex) => {
    setAudioGroups(prev => {
      const updated = [...prev];
      if (updated[groupIndex] && updated[groupIndex].segments[segmentIndex]) {
        if (updated[groupIndex].segments[segmentIndex].url) {
          URL.revokeObjectURL(updated[groupIndex].segments[segmentIndex].url);
        }
        updated[groupIndex].segments.splice(segmentIndex, 1);
        if (mergedAudiosRef.current[groupIndex]) {
          delete mergedAudiosRef.current[groupIndex];
        }
        if (updated[groupIndex].segments.length === 0) {
          updated.splice(groupIndex, 1);
        }
      }
      return updated;
    });
    logAction(ActionTypes.DELETE_SEGMENT, { groupIndex, segmentIndex }, 'info');
    setMessage({ text: '音频片段已删除', type: 'success' });
  }, []);

  // Delete group callback
  const handleDeleteGroup = useCallback((groupIndex) => {
    setAudioGroups(prev => {
      const updated = [...prev];
      if (updated[groupIndex]) {
        updated[groupIndex].segments.forEach(seg => {
          if (seg.url) URL.revokeObjectURL(seg.url);
        });
        if (mergedAudiosRef.current[groupIndex]) {
          delete mergedAudiosRef.current[groupIndex];
        }
        updated.splice(groupIndex, 1);
      }
      return updated;
    });
    logAction(ActionTypes.DELETE_GROUP, { groupIndex }, 'info');
    setMessage({ text: '音频组已删除', type: 'success' });
  }, []);

  // Update group name callback
  const handleUpdateGroupName = useCallback((groupIndex, newName) => {
      setAudioGroups(prev => {
          const updated = [...prev];
          if (updated[groupIndex]) {
              updated[groupIndex] = { ...updated[groupIndex], index: newName };
          }
          return updated;
      });
  }, []);

  // Count literal occurrences of `find` in `text` (plain text, not regex)
  const countOccurrences = (text, find) => (text ? text.split(find).length - 1 : 0);

  // Live preview of how many places will be replaced
  const replacePreviewCount = replaceFind
    ? audioGroups.reduce((sum, group) =>
        sum + group.segments.reduce((s, seg) => s + countOccurrences(seg.text, replaceFind), 0)
            + countOccurrences(group.text, replaceFind), 0)
    : 0;

  // Batch replace text across all groups in the workspace
  const handleBatchReplace = useCallback(() => {
    const find = replaceFind;
    if (!find) {
      setMessage({ text: '请输入要查找的内容', type: 'error' });
      return;
    }

    let totalReplaced = 0;
    const updated = audioGroups.map(group => {
      const newSegments = group.segments.map(seg => {
        const count = countOccurrences(seg.text, find);
        if (count === 0) return seg;
        totalReplaced += count;
        return { ...seg, text: seg.text.split(find).join(replaceWith) };
      });
      const newGroupText = countOccurrences(group.text, find) > 0
        ? group.text.split(find).join(replaceWith)
        : group.text;
      const changed = newSegments.some((s, i) => s !== group.segments[i]) || newGroupText !== group.text;
      if (!changed) return group;
      return { ...group, text: newGroupText, segments: newSegments, isUploaded: false };
    });

    if (totalReplaced === 0) {
      setMessage({ text: `未找到「${find}」`, type: 'warning' });
      return;
    }

    setAudioGroups(updated);
    // Text no longer matches the existing audio; drop merged cache so
    // downloads/uploads re-merge, and force re-synthesis by the user
    mergedAudiosRef.current = {};
    logAction(ActionTypes.BATCH_REPLACE, { find, replacement: replaceWith, count: totalReplaced }, 'success');
    setMessage({ text: `已替换 ${totalReplaced} 处文本，现有音频与新文本不一致，请重新合成`, type: 'success' });
    setReplaceDialogOpen(false);
  }, [audioGroups, replaceFind, replaceWith]);

  // Regenerate segment
  const handleRegenerateSegment = useCallback(async (groupIndex, segmentIndex, newText) => {
    try {
      const blob = await generateSingleAudio(newText, voice, speed, volume, pitch, sampleRate);
      const audioUrl = URL.createObjectURL(blob);
      handleUpdateSegment(groupIndex, segmentIndex, {
        text: newText,
        blob,
        url: audioUrl,
        error: undefined,
        played: false
      });
      // 重新合成后同步刷新该组的合成参数快照为当前全局参数
      setAudioGroups(prev => prev.map((g, idx) =>
        idx === groupIndex ? { ...g, synthParams: { voice, speed, volume, pitch, sampleRate } } : g
      ));
      logAction(ActionTypes.REGENERATE_SEGMENT, { groupIndex, segmentIndex }, 'success');
      setMessage({ text: '音频片段重新生成成功！', type: 'success' });
    } catch (error) {
      logAction(ActionTypes.REGENERATE_SEGMENT, { error: error.message }, 'error');
      setMessage({ text: `重新生成音频失败: ${error.message}`, type: 'error' });
      throw error;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sampleRate is passed to generateSingleAudio and must stay fresh
  }, [voice, speed, volume, pitch, sampleRate, generateSingleAudio, handleUpdateSegment]);

  // Generate test audio for testing
  const handleAddTestData = useCallback(() => {
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const sampleRate = 8000;
      const segmentDefs = [
        { type: 'tone', freq: 440, duration: 2 },
        { type: 'sweep', from: 220, to: 880, duration: 2 }
      ];

      const segments = segmentDefs.map(def => {
        const duration = def.duration || 1;
        const numSamples = Math.floor(sampleRate * duration);
        const buffer = audioContext.createBuffer(1, numSamples, sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < numSamples; i++) {
          const t = i / sampleRate;
          let sample = 0;
          if (def.type === 'tone') {
            sample = 0.6 * Math.sin(2 * Math.PI * def.freq * t);
          } else if (def.type === 'sweep') {
            const freq = def.from + (def.to - def.from) * (t / duration);
            sample = 0.6 * Math.sin(2 * Math.PI * freq * t);
          }
          data[i] = Math.max(-1, Math.min(1, sample));
        }

        const wavBlob = bufferToWave(buffer, buffer.length);
        const url = URL.createObjectURL(wavBlob);
        return {
          text: `测试片段 ${def.type} (${def.duration}s)`,
          blob: wavBlob,
          url,
          played: false
        };
      });

      const newGroup = {
        index: `测试语料-${Date.now()}`,
        text: '测试用语料（自动生成）',
        segments,
        baizeData: {
            id: `test-id-${Date.now()}`,
            text: '测试用语料（自动生成）',
            originalData: { isPlay: false }
        },
        isUploaded: false,
        hasUploadedHistory: false
      };

      setAudioGroups(prev => [newGroup, ...prev]);
      // Set baizeDataRef to fake valid state for progress bar
      if (!baizeDataRef.current) {
          baizeDataRef.current = [{ id: 'test', text: 'test' }];
      }
      logAction(ActionTypes.ADD_TEST_DATA, {}, 'info');
      setMessage({ text: '已添加测试数据', type: 'success' });
    } catch (error) {
      setMessage({ text: `生成测试数据失败: ${error.message}`, type: 'error' });
    }
  }, [setAudioGroups, setMessage]);

  const showProgress = audioGroups.length > 0 && baizeDataRef.current;

  return (
      <Container maxWidth="xl" sx={{ py: 3 }}>
          {/* <Grid container spacing={3} justifyContent="center"> */}
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                gap: 3,
                px: 3,
                py: 3,
                minWidth: 1200,        // 👈 整个页面的“安全宽度”
                flexWrap: 'nowrap',   // 👈 关键：禁止换行
                // overflowX: 'auto',     // 👈 屏幕太小就横向滚
                // overflowY: 'visible'

              }}
            >
              {/* Login/User Menu Button */}
              <Box sx={{ position: 'absolute', top: 20, right: 20, zIndex: 1000 }}>
                  {!user ? (
                      <Fab
                        color="primary"
                        aria-label="login"
                        onClick={handleLoginOpen}
                        size="medium"
                      >
                          <LoginIcon />
                      </Fab>
                  ) : (
                      <>
                          <Box
                              onClick={handleOpenUserMenu}
                              sx={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 1,
                                  bgcolor: 'white',
                                  p: 1,
                                  px: 2,
                                  borderRadius: 20,
                                  boxShadow: 1,
                                  cursor: 'pointer',
                                  transition: 'all 0.2s',
                                  '&:hover': {
                                      bgcolor: '#f5f5f5',
                                      boxShadow: 2
                                  }
                              }}
                          >
                              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                                  {user.account}
                              </Typography>
                              <KeyboardArrowDownIcon color="action" />
                          </Box>
                          <Menu
                              sx={{ mt: '45px' }}
                              id="menu-appbar"
                              anchorEl={anchorElUser}
                              anchorOrigin={{
                                  vertical: 'top',
                                  horizontal: 'right',
                              }}
                              keepMounted
                              transformOrigin={{
                                  vertical: 'top',
                                  horizontal: 'right',
                              }}
                              open={Boolean(anchorElUser)}
                              onClose={handleCloseUserMenu}
                          >
                              <MenuItem disabled>
                                  <Typography variant="caption" display="block" gutterBottom>
                                      {workspaceInfo ? (
                                        <>
                                            {new Date(workspaceInfo.timestamp).toLocaleString()}
                                            <br />
                                            已保存 {workspaceInfo.count} 条语料
                                        </>
                                      ) : '暂无保存记录'}
                                  </Typography>
                              </MenuItem>
                              <Divider />
                              <MenuItem onClick={handleLogoutWrapper}>
                                  <ListItemIcon>
                                      <LogoutIcon fontSize="small" />
                                  </ListItemIcon>
                                  <ListItemText>退出登录</ListItemText>
                              </MenuItem>
                              <Divider />
                              <MenuItem onClick={handleClearWorkspace} sx={{ color: 'error.main' }}>
                                  <ListItemIcon>
                                      <DeleteIcon fontSize="small" color="error" />
                                  </ListItemIcon>
                                  <ListItemText>删除工作区</ListItemText>
                              </MenuItem>
                          </Menu>
                      </>
                  )}
              </Box>

            {/* <Grid item xs={12} md={5}> */}
                <Paper
                  sx={{
                    p: 3,
                    position: 'sticky',
                    top: 24,
                    maxHeight: 400, // 👈 关键
                    maxWidth: 350,
                    overflowY: 'auto',
                    '&::before': {
                    content: '""',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: '4px',
                    background: 'linear-gradient(90deg, #6C5CE7, #00CEC9)',
                  }
                  }}
                >
                  <Typography variant="h6" gutterBottom>
                    运用文字：
                  </Typography>

                  <Typography variant="body1">
                    1、加入承接词、语气助词，让合成更自然
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: 'pre-line' }}
                  >
                    <br></br>
                    {contentLeft}
                  </Typography>
                </Paper>
            {/* </Grid> */}

            {/* <Grid item xs={12} md={7} display="flex" justifyContent="center"> */}
              <Paper 
                elevation={3} 
                sx={{ 
                  p: 3, 
                  borderRadius: 4,
                  // position: 'relative',
                  overflow: 'hidden',
                  '&::before': {
                    content: '""',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: '4px',
                    background: 'linear-gradient(90deg, #6C5CE7, #00CEC9)',
                  }
                }}
              >
                <Typography 
                  variant="h4" 
                  component="h1" 
                  align="center" 
                  sx={{ 
                    mb: 1, 
                    fontWeight: 700,
                    '&::after': {
                      content: '""',
                      display: 'block',
                      width: '60px',
                      height: '3px',
                      background: 'linear-gradient(90deg, #6C5CE7, #00CEC9)',
                      margin: '12px auto',
                      borderRadius: '2px'
                    }
                  }}
                >
                  语音合成
                </Typography>

                <Typography 
                  align="center" 
                  color="text.secondary" 
                  sx={{ mb: 3, maxWidth: '600px', mx: 'auto' }}
                >
                  输入文本或上传Excel文件，每行文本可按句号、问号分割成独立的音频片段，打包导出时会自动合并为完整音频
                </Typography>

                {/* Controls Grid */}
                <TtsControls
                  voice={voice}
                  setVoice={setVoice}
                  voiceOptions={voiceOptions}
                  speed={speed}
                  setSpeed={setSpeed}
                  volume={volume}
                  setVolume={setVolume}
                  sampleRate={sampleRate}
                  setSampleRate={setSampleRate}
                  pitch={pitch}
                  setPitch={setPitch}
                  splitOption={splitOption}
                  setSplitOption={setSplitOption}
                />

                {/* Tabs */}
                <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                  <Tabs value={tabValue} onChange={(e, v) => setTabValue(v)} centered>
                    <Tab icon={<CloudDownloadIcon />} iconPosition="start" label="从白泽导入" />
                    <Tab icon={<UploadFileIcon />} iconPosition="start" label="Excel文件批量合成" />
                    <Tab icon={<KeyboardIcon />} iconPosition="start" label="输入文本逐行合成" />
                  </Tabs>
                </Box>

                {/* Tab Panels */}
                <Box sx={{ mb: 3 }}>
                  {tabValue === 0 && (
                     <Box sx={{
                      p: 3,
                      bgcolor: 'rgba(108, 92, 231, 0.03)',
                      borderRadius: 2,
                      border: '1px dashed',
                      borderColor: 'primary.light'
                    }}>
                       <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        从白泽系统导入话术语料作为编辑器初始内容。
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
                          <Button
                              variant="contained"
                              startIcon={<CloudDownloadIcon />}
                              onClick={handleOpenScriptDialog}
                              sx={{ px: 4 }}
                          >
                              导入话术内容
                          </Button>
                      </Box>
                    </Box>
                  )}

                  {tabValue === 1 && (
                    <Box sx={{ 
                      p: 3, 
                      bgcolor: 'rgba(108, 92, 231, 0.03)', 
                      borderRadius: 2,
                      border: '1px dashed',
                      borderColor: 'primary.light'
                    }}>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        请上传包含"语料名称"、"文字内容"列的Excel文件，支持xlsx格式
                      </Typography>
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                          <Button
                            variant="contained"
                            startIcon={<ContentPasteIcon />}
                            onClick={handleOpenPasteDialog}
                            sx={{ whiteSpace: 'nowrap' }}
                          >
                            从剪贴板粘贴
                          </Button>
                          <Button
                            variant="contained"
                            component="label"
                            startIcon={<UploadFileIcon />}
                            sx={{ whiteSpace: 'nowrap' }}
                          >
                            点此选择xlsx文件
                            <input
                              type="file"
                              hidden
                              accept=".xlsx,.xls"
                              ref={fileInputRef}
                              onChange={handleFileChange}
                            />
                          </Button>
                          <Box sx={{
                            flex: 1,
                            p: 1.5,
                            bgcolor: 'white',
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'divider'
                          }}>
                            {fileName}
                          </Box>
                        </Box>
                        {excelParseInfo && (
                          <Alert severity="success" sx={{ mt: 1 }}>
                            <Typography variant="body2" fontWeight={600}>
                              已解析 {excelParseInfo.count} 条语料，点击"开始逐个合成音频"生成
                            </Typography>
                            {excelParseInfo.preview.map((item, i) => (
                              <Typography key={i} variant="caption" display="block" color="text.secondary" sx={{ mt: 0.5 }}>
                                {i + 1}. {item.index}：{item.text.length > 40 ? item.text.slice(0, 40) + '…' : item.text}
                              </Typography>
                            ))}
                            {excelParseInfo.count > 5 && (
                              <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 0.5 }}>
                                … 共 {excelParseInfo.count} 条
                              </Typography>
                            )}
                          </Alert>
                        )}

                      </Box>
                    </Box>
                  )}
                  {tabValue === 2 && (
                    <Box sx={{ 
                      p: 3, 
                      bgcolor: 'rgba(108, 92, 231, 0.03)', 
                      borderRadius: 2,
                      border: '1px dashed',
                      borderColor: 'primary.light'
                    }}>
                      <TextField
                        multiline
                        rows={6}
                        fullWidth
                        placeholder={`请输入文本，一行一个文本，每个文本可按句号、问号分割成片段...\n例如：\n这是第一行文本。\n这是第二行文本。`}
                        value={textInput}
                        onChange={(e) => setTextInput(e.target.value)}
                      />
                    </Box>
                  )}
                </Box>

                {/* Global Action Buttons */}
                <Box sx={{ mb: 3 }}>
                   {/* Row 1: Synthesis Button (Centered) */}
                   <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2, gap: 2, flexWrap: 'wrap' }}>
                     <Button
                      variant="contained"
                      size="medium"
                      startIcon={isGenerating ? <CircularProgress size={20} color="inherit" /> : <BoltIcon />}
                      onClick={handleSynthesize}
                      disabled={isGenerating}
                      className={!isGenerating ? 'pulse-animation' : ''}
                      sx={{
                        borderRadius: '8px',
                        fontWeight: 'bold',
                        boxShadow: '0 4px 14px 0 rgba(108, 92, 231, 0.39)',
                        background: 'linear-gradient(45deg, #6C5CE7 30%, #a29bfe 90%)',
                      }}
                    >
                      {isGenerating ? '生成中...' : '开始逐个合成音频'}
                    </Button>
                    <Button
                      variant="outlined"
                      size="medium"
                      startIcon={<FindReplaceIcon />}
                      onClick={() => setReplaceDialogOpen(true)}
                      disabled={audioGroups.length === 0 || isGenerating}
                      sx={{ borderRadius: '8px' }}
                    >
                      批量替换文本
                    </Button>
                   </Box>

                  {/* Row 2: Export and Upload Buttons */}
                  <Grid container spacing={2}>
                     <Grid size={4}>
                        <Button
                            fullWidth
                            variant="contained"
                            color="secondary"
                            startIcon={isDownloading ? <CircularProgress size={20} color="inherit" /> : <DownloadIcon />}
                            onClick={handleDownloadAll}
                            disabled={audioGroups.length === 0 || isDownloading}
                            sx={{ borderRadius: '8px', py: 1 }}
                        >
                            {isDownloading ? '打包中...' : '打包导出所有音频'}
                        </Button>
                     </Grid>
                     <Grid size={4}>
                         <Button
                            fullWidth
                            variant="contained"
                            color="info" // Using info or secondary for visual distinction
                            startIcon={<DescriptionIcon />}
                            onClick={handleExportExcel}
                            disabled={audioGroups.length === 0 || isGenerating}
                             sx={{ borderRadius: '8px', py: 1 }}
                         >
                             导出Excel文件
                         </Button>
                     </Grid>
                     <Grid size={4}>
                         <Button
                            fullWidth
                            variant="contained"
                            color="success"
                            startIcon={isUploading ? <CircularProgress size={20} color="inherit" /> : <CloudUploadIcon />}
                            onClick={handleBatchUploadClick}
                            disabled={isUploading}
                             sx={{ borderRadius: '8px', py: 1 }}
                        >
                            {isUploading ? '正在上传...' : '批量上传到白泽'}
                        </Button>
                     </Grid>
                  </Grid>
                </Box>

                {/* Progress */}
                <Box sx={{ 
                  p: 2, 
                  bgcolor: '#F8F9FA', 
                  borderRadius: 2, 
                  border: '1px solid',
                  borderColor: 'divider',
                  mb: 2
                }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography variant="body2" fontWeight={600}>{status}</Typography>
                    <Typography variant="body2" color="text.secondary">{progress}%</Typography>
                  </Box>
                  <LinearProgress 
                    variant="determinate" 
                    value={progress} 
                    sx={{ 
                      height: 8, 
                      borderRadius: 4,
                      '& .MuiLinearProgress-bar': {
                        background: 'linear-gradient(90deg, #6C5CE7, #00CEC9)'
                      }
                    }} 
                  />
                </Box>

                {/* 错误弹窗：任何 type=error 的报错都用模态弹窗强制提示，防止用户错过 */}
                <Dialog
                  open={message.type === 'error' && !!message.text}
                  onClose={() => setMessage({ text: '', type: '' })}
                  maxWidth="sm"
                  fullWidth
                >
                  <DialogTitle sx={{ color: 'error.main' }}>
                    错误提示
                  </DialogTitle>
                  <DialogContent>
                    <Typography>{message.text}</Typography>
                  </DialogContent>
                  <DialogActions>
                    <Button
                      onClick={() => setMessage({ text: '', type: '' })}
                      variant="contained"
                    >
                      确定
                    </Button>
                  </DialogActions>
                </Dialog>

                {/* Message（仅成功等非错误信息使用内联 Alert） */}
                {message.text && message.type !== 'error' && (
                  <Alert
                    severity={message.type === 'error' ? 'error' : 'success'}
                    sx={{ mb: 2 }}
                    onClose={() => setMessage({ text: '', type: '' })}
                  >
                    {message.text}
                  </Alert>
                )}

                {/* Audio List */}
                <Box>
                  {audioGroups.map((group, groupIndex) => (
                    <AudioGroup
                      key={`group-${groupIndex}`}
                      group={group}
                      groupIndex={groupIndex}
                      voice={voice}
                      checked={group.checked}
                      onToggle={(val) => handleToggleGroup(groupIndex, val)}
                      onDeleteGroup={handleDeleteGroup}
                      onDeleteSegment={handleDeleteSegment}
                      onUpdateSegment={handleUpdateSegment}
                      onRegenerateSegment={handleRegenerateSegment}
                      onUploadGroup={handleSingleGroupUpload}
                      onUpdateGroupName={handleUpdateGroupName}
                      mergeAudioSegments={mergeAudioSegments}
                      mergedAudiosRef={mergedAudiosRef}
                      setMessage={setMessage}
                      isGlobalUploading={uploadingGroupIndices.has(groupIndex)}
                    />
                  ))}
                </Box>
              </Paper>
            {/* </Grid> */}

             {/* 更新日志 FAB（原问号帮助按钮替换为更新日志入口） */}
             <Fab
                color="info"
                aria-label="changelog"
                onClick={() => setChangelogOpen(true)}
                sx={{
                    position: 'fixed',
                    bottom: showProgress ? 300 : 200,
                    right: 40,
                    zIndex: 1000,
                    boxShadow: '0 8px 16px rgba(9, 132, 227, 0.4)',
                    transition: 'bottom 0.3s ease',
                    background: 'linear-gradient(45deg, #0984e3, #74b9ff)',
                    '&:hover': {
                        transform: 'scale(1.1)',
                        boxShadow: '0 12px 20px rgba(9, 132, 227, 0.5)'
                    }
                }}
             >
                <HistoryIcon />
             </Fab>

             {/* Test Data FAB */}
             <Fab
                color="primary"
                aria-label="add test data"
                onClick={handleAddTestData}
                sx={{
                    position: 'fixed',
                    bottom: showProgress ? 220 : 120,
                    right: 40,
                    zIndex: 1000,
                    boxShadow: '0 8px 16px rgba(108, 92, 231, 0.4)',
                    transition: 'bottom 0.3s ease',
                    background: 'linear-gradient(45deg, #6C5CE7, #a29bfe)',
                    '&:hover': {
                        transform: 'scale(1.1)',
                        boxShadow: '0 12px 20px rgba(108, 92, 231, 0.5)'
                    }
                }}
             >
                <ScienceIcon />
             </Fab>

             {/* Floating Progress Bar */}
             {audioGroups.length > 0 && baizeDataRef.current && (
                <Box
                    sx={{
                        position: 'fixed',
                        bottom: 40,
                        right: 40,
                        bgcolor: 'background.paper',
                        boxShadow: 3,
                        borderRadius: 4,
                        p: 2,
                        zIndex: 1000,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                        transition: 'all 0.3s ease',
                    }}
                >
                    <IconButton
                        onClick={() => setIsProgressExpanded(!isProgressExpanded)}
                        size="small"
                        aria-label="toggle progress bar"
                        sx={{ mr: isProgressExpanded ? 1 : 0 }}
                    >
                        {isProgressExpanded ? <KeyboardArrowRightIcon /> : <KeyboardArrowLeftIcon />}
                    </IconButton>

                    {isProgressExpanded && (
                        <>
                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', mr: 1, minWidth: 150 }}>
                                <Typography variant="body2" component="div" sx={{ fontWeight: 'bold' }}>
                                    目标话术：
                                    <Typography
                                        component="span"
                                        variant="body2"
                                        onClick={handleLinkScript}
                                        sx={{
                                            color: '#0984e3',
                                            cursor: 'pointer',
                                            textDecoration: 'underline',
                                            fontWeight: 'bold',
                                            '&:hover': { color: '#74b9ff' }
                                        }}
                                    >
                                        {targetScript ? targetScript.scriptName : '未选择'}
                                    </Typography>
                                </Typography>
                                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                    <Typography variant="caption" color="text.secondary" sx={{ mr: 1 }}>
                                        文本同步
                                    </Typography>
                                    <Switch
                                        size="small"
                                        checked={syncTextEnabled}
                                        onChange={(e) => setSyncTextEnabled(e.target.checked)}
                                        inputProps={{ 'aria-label': 'sync text switch' }}
                                    />
                                </Box>
                            </Box>

                            <Divider orientation="vertical" flexItem sx={{ height: 40, alignSelf: 'center' }} />
                        </>
                    )}

                    <Box sx={{ position: 'relative', display: 'inline-flex' }}>
                        <CircularProgress
                            variant="determinate"
                            value={(audioGroups.filter(g => g.isUploaded).length / audioGroups.length) * 100}
                            size={50}
                            thickness={4}
                            sx={{ color: '#00CEC9' }}
                        />
                        <Box
                            sx={{
                                top: 0,
                                left: 0,
                                bottom: 0,
                                right: 0,
                                position: 'absolute',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                            }}
                        >
                            <Typography variant="caption" component="div" color="text.secondary">
                                {Math.round((audioGroups.filter(g => g.isUploaded).length / audioGroups.length) * 100)}%
                            </Typography>
                        </Box>
                    </Box>
                    <Box>
                        <Typography variant="subtitle2" fontWeight="bold">
                            上传进度
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            {audioGroups.filter(g => g.isUploaded).length} / {audioGroups.length}
                        </Typography>
                    </Box>
                </Box>
            )}
          
            {/* <Grid item xs={12} md={5}> */}
                <Paper
                  sx={{
                    p: 3,
                    position: 'sticky',
                    top: 24,
                    maxHeight: 500, // 👈 关键
                    maxWidth: 350,
                    overflowY: 'auto',
                    '&::before': {
                    content: '""',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: '4px',
                    background: 'linear-gradient(90deg, #6C5CE7, #00CEC9)',
                  }}
                  }
                >
                  <Typography variant="h6" gutterBottom>
                    运用文字：
                  </Typography>

                  <Typography variant="body1">
                    2、注意多音字
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: 'pre-line' }}
                  >
                    {contentRight1}
                    <br></br>
                  </Typography>

                  <Typography variant="body1">
                    3、带流程的重要环节，担心合成读的太快，可以加上：
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: 'pre-line' }}
                  >
                    {contentRight2}
                    <br></br>
                  </Typography>

                  <Typography variant="body1">
                    运用标点符号
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: 'pre-line' }}
                  >
                    {contentRight3}
                    <br></br>
                  </Typography>
                </Paper>
            {/* </Grid> */}

          {/* </Grid> */}
          </Box>

          <Dialog open={openPasteDialog} onClose={handleClosePasteDialog} maxWidth="md" fullWidth>
            <DialogTitle>从剪贴板粘贴数据</DialogTitle>
            <DialogContent>
              <Typography variant="body2" sx={{ mb: 2 }}>
                请从Excel中复制表格内容（包含表头"语料名称"和"文字内容"），并粘贴到下方文本框中。
              </Typography>
              <TextField
                autoFocus
                margin="dense"
                id="paste-content"
                label="粘贴区域"
                type="text"
                fullWidth
                multiline
                rows={10}
                variant="outlined"
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder={`语料名称\t文字内容\n001\t你好世界\n002\t测试文本`}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={handleClosePasteDialog}>取消</Button>
              <Button onClick={handlePasteConfirm} variant="contained">确认导入</Button>
            </DialogActions>
          </Dialog>

          {/* Login Dialog */}
          <Dialog open={loginOpen} onClose={handleLoginClose}>
            <DialogTitle>登录白泽系统</DialogTitle>
            <DialogContent sx={{ pt: 2, minWidth: 300 }}>
                <TextField
                    autoFocus
                    margin="dense"
                    label="用户名"
                    type="text"
                    fullWidth
                    variant="outlined"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    sx={{ mb: 2 }}
                />
                <TextField
                    margin="dense"
                    label="密码"
                    type="password"
                    fullWidth
                    variant="outlined"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                />
            </DialogContent>
            <DialogActions>
                <Button onClick={handleLoginClose}>取消</Button>
                <Button onClick={handleLoginSubmit} variant="contained">登录</Button>
            </DialogActions>
          </Dialog>

          {/* Script Selection Dialog */}
          <ScriptSelectionDialog
            open={scriptDialogOpen}
            onClose={() => {
              setScriptDialogOpen(false);
              // Clean up uploading state if cancelled during single upload flow
              if (scriptDialogMode === 'single_upload' && singleUploadGroupIndex !== null) {
                setUploadingGroupIndices(prev => {
                  const newSet = new Set(prev);
                  newSet.delete(singleUploadGroupIndex);
                  return newSet;
                });
                setSingleUploadGroupIndex(null);
              }
            }}
            onConfirm={handleScriptDialogConfirm}
            scripts={scriptList}
            loading={isFetchingScripts}
            searchTerm={scriptSearch}
            onSearchChange={(e) => setScriptSearch(e.target.value)}
            selectedScript={selectedScript}
            onSelectScript={handleScriptSelect}
            syncTextEnabled={syncTextEnabled}
            onSyncTextChange={(e) => setSyncTextEnabled(e.target.checked)}
            statusFilter={scriptStatusFilter}
            onStatusFilterChange={handleScriptStatusFilterChange}
          />

          {/* Result Dialog */}
          <Dialog open={resultDialogOpen} onClose={() => setResultDialogOpen(false)}>
            <DialogTitle>操作结果提示</DialogTitle>
            <DialogContent>
                <Typography>{resultDialogMessage}</Typography>
            </DialogContent>
            <DialogActions>
                <Button onClick={() => setResultDialogOpen(false)} autoFocus>确定</Button>
            </DialogActions>
          </Dialog>

          {/* 上传前提醒弹窗（源话术参数差异 / 音色一致性 共用） */}
          <ParamDiffDialog
            open={paramDiffDialogOpen}
            diffs={paramDiffs}
            onConfirm={handleParamDiffConfirm}
            onCancel={handleParamDiffCancel}
            title={paramDiffContext.title}
            message={paramDiffContext.message}
            sourceLabel={paramDiffContext.sourceLabel}
            currentLabel={paramDiffContext.currentLabel}
          />

          {/* Corpus Selection Dialog */}
          <CorpusSelectionDialog
            open={corpusDialogOpen}
            onClose={() => setCorpusDialogOpen(false)}
            onConfirm={handleCorpusConfirm}
            corpusList={corpusList}
            scriptName={tempScript?.scriptName}
          />

          {/* 更新日志弹窗 */}
          <ChangelogDialog open={changelogOpen} onClose={() => setChangelogOpen(false)} />

          {/* Update Notification Dialog */}
          <UpdateNotificationDialog
            open={updateDialogOpen}
            onClose={handleUpdateDialogClose}
            updateInfo={updateInfo}
          />

          {/* Batch Replace Dialog */}
          <Dialog
            open={replaceDialogOpen}
            onClose={() => setReplaceDialogOpen(false)}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle>批量替换文本</DialogTitle>
            <DialogContent dividers>
              <TextField
                autoFocus
                fullWidth
                label="查找内容"
                value={replaceFind}
                onChange={(e) => setReplaceFind(e.target.value)}
                sx={{ mb: 2 }}
              />
              <TextField
                fullWidth
                label="替换为（可为空，即删除查找内容）"
                value={replaceWith}
                onChange={(e) => setReplaceWith(e.target.value)}
              />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                {!replaceFind
                  ? '请输入要查找的内容'
                  : replacePreviewCount > 0
                    ? `将在工作区中找到 ${replacePreviewCount} 处匹配`
                    : `未找到「${replaceFind}」`}
              </Typography>
              <Alert severity="warning" sx={{ mt: 2 }}>
                替换只会修改文本，现有音频不会变化；替换后请重新合成音频。
              </Alert>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setReplaceDialogOpen(false)}>取消</Button>
              <Button
                variant="contained"
                onClick={handleBatchReplace}
                disabled={!replaceFind || replacePreviewCount === 0}
              >
                全部替换
              </Button>
            </DialogActions>
          </Dialog>
      </Container>
  );
}

export default TtsEditor;
