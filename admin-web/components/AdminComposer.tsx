'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Megaphone,
  MessageSquare,
  Radio,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';

export type ComposerMode = 'post_bot' | 'post_channels' | 'message_all' | 'message_user';
type MediaType = 'text' | 'photo' | 'video' | 'document';

export interface AdminUserItem {
  user_id: number;
  username?: string;
  full_name?: string;
  phone?: string;
  expiry_date?: string;
  is_vip: number;
}

interface AdminComposerProps {
  mode: ComposerMode;
  users: AdminUserItem[];
  channelCount: number;
  prefilledUserId?: string;
}

interface SendResult {
  ok: boolean;
  totalTargets?: number;
  sent?: number;
  failed?: number;
  errors?: string[];
  error?: string;
}

const MODE_META: Record<
  ComposerMode,
  {
    title: string;
    amharicTitle: string;
    subtitle: string;
    badge: string;
    allowMedia: boolean;
    defaultAdminHeader: boolean;
    accentClass: string;
  }
> = {
  post_bot: {
    title: 'Post to Bot',
    amharicTitle: 'ወደ ቦቱ ፖስት ማድረጊያ',
    subtitle: 'ፎቶ፣ ቪድዮ፣ ፋይል ወይም ጽሁፍ (Text) ለሁሉም የቦቱ ተጠቃሚዎች በአንድ ጊዜ ፖስት ያድርጉ።',
    badge: 'All Bot Users',
    allowMedia: true,
    defaultAdminHeader: false,
    accentClass: 'from-amber-400 to-orange-500',
  },
  post_channels: {
    title: 'Post to VIP Channels',
    amharicTitle: 'ወደ ሁሉም VIP ቻናሎች መላኪያ',
    subtitle: 'ወደ ሁሉም VIP ቻናሎች በአንድ ጊዜ ጽሁፍ፣ ፎቶ ወይም ቪድዮ ፖስት ያድርጉ።',
    badge: 'VIP Channels',
    allowMedia: true,
    defaultAdminHeader: false,
    accentClass: 'from-sky-400 to-indigo-500',
  },
  message_all: {
    title: 'Send Message to All Users',
    amharicTitle: 'ለሁሉም ተጠቃሚዎች መልእክት መላኪያ',
    subtitle: 'ለሁሉም የቦቱ ተጠቃሚዎች ማስታወቂያ ወይም መልእክት በፍጥነት ይላኩ።',
    badge: 'Broadcast Message',
    allowMedia: true,
    defaultAdminHeader: false,
    accentClass: 'from-emerald-400 to-teal-500',
  },
  message_user: {
    title: 'Send Message by User ID',
    amharicTitle: 'በ User ID መልእክት መላኪያ',
    subtitle: 'User ID በማስገባት ወይም ተጠቃሚውን በመምረጥ ቀጥታ መልእክት ይላኩ።',
    badge: 'Direct Message',
    allowMedia: true,
    defaultAdminHeader: true,
    accentClass: 'from-violet-400 to-fuchsia-500',
  },
};

const QUICK_TEMPLATES: Record<ComposerMode, Array<{ label: string; text: string }>> = {
  post_bot: [
    {
      label: '🔥 VIP Promo',
      text: '🌟 <b>Wonde VIP ልዩ ቅናሽ!</b>\n\nሁሉንም የVIP ቻናሎች ዛሬውኑ ይቀላቀሉ — ፈጣን እና አውቶማቲክ አገልግሎት!\n\n👉 ለመጀመር /start ይጫኑ።',
    },
    {
      label: '📢 New Update',
      text: '📢 <b>አዲስ መረጃ!</b>\n\nአዳዲስ የVIP ቻናሎች እና ትኩስ መረጃዎች ተጨምረዋል። /start ብለው ይመልከቱ።',
    },
  ],
  post_channels: [
    {
      label: '📌 Channel Notice',
      text: '📢 <b>ውድ የ Wonde VIP አባላት!</b>\n\nአዳዲስ መረጃዎች በየቀኑ እየተለቀቁ ነው። የVIP አባልነትዎ ጊዜ ከማለቁ በፊት ማደስዎን አይርሱ።',
    },
    {
      label: '⚠️ Renewal Alert',
      text: '⏳ <b>ማሳሰቢያ</b>\n\nየVIP ጊዜዎ ሲያልቅ ከቻናሎቹ በራስ-ሰር እንዳይወጡ በቦቱ /start ብለው ጊዜዎን ያድሱ።',
    },
  ],
  message_all: [
    {
      label: '👋 Greeting / Update',
      text: 'ሰላም ውድ የቦታችን ተጠቃሚዎች! 👋\n\nአገልግሎታችንን በፍጥነት እና በጥራት ማግኘት ትችላላችሁ። እርዳታ ከፈለጉ /start ይጫኑ።',
    },
    {
      label: '🔄 Renewal Reminder',
      text: '🔄 <b>የVIP ማሳሰቢያ</b>\n\nየVIP አባልነትዎን ለማደስ ወይም አዲስ ጥቅል ለመግዛት /start የሚለውን ይጫኑ።',
    },
  ],
  message_user: [
    {
      label: '✅ Approved Info',
      text: 'ክፍያዎ ተረጋግጦ የVIP አባልነትዎ ተከፍቷል! አሁን ቻናሎቹን መቀላቀል ይችላሉ።',
    },
    {
      label: '⚠️ Receipt Needed',
      text: 'እባክዎ የክፍያ ደረሰኝዎን (Screenshot ወይም ትክክለኛ TID ሊንክ) እንደገና ይላኩልን።',
    },
  ],
};

export default function AdminComposer({
  mode,
  users,
  channelCount,
  prefilledUserId,
}: AdminComposerProps) {
  const meta = MODE_META[mode];

  const [mediaType, setMediaType] = useState<MediaType>('text');
  const [text, setText] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);

  const [targetUserId, setTargetUserId] = useState(prefilledUserId || '');
  const [userSearch, setUserSearch] = useState('');
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  const [includeAdminHeader, setIncludeAdminHeader] = useState(meta.defaultAdminHeader);
  const [showButtonFields, setShowButtonFields] = useState(false);
  const [buttonText, setButtonText] = useState('');
  const [buttonUrl, setButtonUrl] = useState('');

  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync prefilled User ID when navigating from table "Message" button
  useEffect(() => {
    if (prefilledUserId) {
      setTargetUserId(prefilledUserId);
    }
  }, [prefilledUserId]);

  // Reset admin header default & result when switching modes
  useEffect(() => {
    setIncludeAdminHeader(MODE_META[mode].defaultAdminHeader);
    setResult(null);
    setConfirmOpen(false);
  }, [mode]);

  // Manage local object URL preview for selected file
  useEffect(() => {
    if (!file) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const selectedUser = useMemo(() => {
    const clean = targetUserId.trim();
    if (!clean) return null;
    return users.find((u) => String(u.user_id) === clean) || null;
  }, [targetUserId, users]);

  const matchedUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users.slice(0, 8);
    return users
      .filter(
        (u) =>
          String(u.user_id).includes(q) ||
          (u.full_name || '').toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [userSearch, users]);

  const recipientCount =
    mode === 'post_channels'
      ? channelCount
      : mode === 'message_user'
      ? 1
      : users.length;

  const insertHtmlTag = (openTag: string, closeTag: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => `${prev}${openTag}${closeTag}`);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const selected = text.slice(start, end) || 'text';
    const next = `${text.slice(0, start)}${openTag}${selected}${closeTag}${text.slice(end)}`;
    setText(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + openTag.length, start + openTag.length + selected.length);
    }, 0);
  };

  const handleFileChange = (picked: File | null) => {
    if (!picked) {
      setFile(null);
      return;
    }
    setFile(picked);
    if (picked.type.startsWith('image/')) {
      setMediaType('photo');
    } else if (picked.type.startsWith('video/')) {
      setMediaType('video');
    } else {
      setMediaType('document');
    }
  };

  const validateBeforeSend = (): string | null => {
    if (mode === 'message_user' && !/^-?\d+$/.test(targetUserId.trim())) {
      return 'እባክዎ ትክክለኛ የ Telegram User ID (ቁጥር) ያስገቡ ወይም ከዝርዝሩ ውስጥ ይምረጡ።';
    }
    if (mediaType === 'text' && !text.trim()) {
      return 'እባክዎ የሚላከውን መልእክት (Text) ይጻፉ።';
    }
    if (mediaType !== 'text' && !file && !mediaUrl.trim()) {
      return `እባክዎ ${mediaType} ፋይል ይምረጡ ወይም ቀጥታ URL / file_id ያስገቡ።`;
    }
    if (file && file.size > 4.2 * 1024 * 1024) {
      return 'ፋይሉ ከ 4.2 MB በላይ ነው (Vercel upload limit)። ለትላልቅ ቪድዮ/ፋይል URL ወይም Telegram file_id ይጠቀሙ።';
    }
    if (buttonText.trim() && !/^(https?:\/\/|tg:\/\/)/i.test(buttonUrl.trim())) {
      return 'የ Button URL በ https:// ወይም http:// መጀመር አለበት።';
    }
    return null;
  };

  const executeSend = async () => {
    const validationErr = validateBeforeSend();
    if (validationErr) {
      setResult({ ok: false, error: validationErr });
      setConfirmOpen(false);
      return;
    }

    setConfirmOpen(false);
    setSending(true);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('mediaType', mediaType);
      formData.append('text', text.trim());
      formData.append('mediaUrl', mediaUrl.trim());
      formData.append('targetUserId', targetUserId.trim());
      formData.append('includeAdminHeader', String(includeAdminHeader));

      if (showButtonFields && buttonText.trim() && buttonUrl.trim()) {
        formData.append('buttonText', buttonText.trim());
        formData.append('buttonUrl', buttonUrl.trim());
      }
      if (file && mediaType !== 'text') {
        formData.append('file', file);
      }

      const res = await fetch('/api/admin/send', {
        method: 'POST',
        body: formData,
      });
      const json: SendResult = await res.json();
      setResult(json);
    } catch (err: any) {
      setResult({
        ok: false,
        error: err?.message || 'መልእክቱን በመላክ ላይ ስህተት ተፈጥሯል።',
      });
    } finally {
      setSending(false);
    }
  };

  const handlePrimarySubmit = () => {
    const validationErr = validateBeforeSend();
    if (validationErr) {
      setResult({ ok: false, error: validationErr });
      return;
    }
    if (mode !== 'message_user' && recipientCount > 1) {
      setConfirmOpen(true);
    } else {
      executeSend();
    }
  };

  const previewText = useMemo(() => {
    const body = text.trim();
    if (includeAdminHeader && body) {
      return `🔔 ከ Admin የተላከ መልእክት\n\n${body}`;
    }
    if (includeAdminHeader && !body) {
      return '🔔 ከ Admin የተላከ መልእክት';
    }
    return body;
  }, [text, includeAdminHeader]);

  const ModeIcon =
    mode === 'post_bot'
      ? Bot
      : mode === 'post_channels'
      ? Radio
      : mode === 'message_all'
      ? Megaphone
      : MessageSquare;

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 sm:p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-11 h-11 rounded-xl bg-gradient-to-br ${meta.accentClass} text-slate-950 flex items-center justify-center shrink-0 shadow-lg`}
            >
              <ModeIcon className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-white">{meta.title}</h2>
                <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-slate-800 text-amber-300 border border-slate-700">
                  {meta.amharicTitle}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">{meta.subtitle}</p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 self-start sm:self-auto shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {mode === 'post_channels'
              ? `${channelCount} VIP Channels`
              : mode === 'message_user'
              ? 'Single User Target'
              : `${users.length} Bot Users`}
          </div>
        </div>
      </div>

      {/* Main 2-column Layout (1 column on mobile, 2 on lg desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Composer Form */}
        <div className="lg:col-span-7 rounded-2xl bg-slate-900/70 border border-slate-800 p-4 sm:p-6 space-y-5 shadow-xl">
          {/* Target User Selector (only for message_user) */}
          {mode === 'message_user' && (
            <div className="space-y-3 p-3.5 sm:p-4 rounded-xl bg-slate-950/80 border border-slate-800">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                1. Target User ID (የተጠቃሚ User ID)
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Enter User ID (e.g. 8614122635)"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm font-mono text-amber-300 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />

                <div className="relative">
                  <div className="flex items-center px-3 rounded-xl bg-slate-900 border border-slate-700 focus-within:border-violet-500">
                    <Search className="w-4 h-4 text-slate-500 shrink-0" />
                    <input
                      type="text"
                      placeholder="Search user by name / @ / phone..."
                      value={userSearch}
                      onFocus={() => setShowUserDropdown(true)}
                      onChange={(e) => {
                        setUserSearch(e.target.value);
                        setShowUserDropdown(true);
                      }}
                      className="w-full px-2.5 py-2.5 bg-transparent text-sm text-slate-200 placeholder-slate-500 focus:outline-none"
                    />
                    {userSearch && (
                      <button
                        type="button"
                        onClick={() => setUserSearch('')}
                        className="text-slate-500 hover:text-slate-300"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {showUserDropdown && matchedUsers.length > 0 && (
                    <div className="absolute z-30 mt-1.5 w-full max-h-60 overflow-y-auto rounded-xl bg-slate-900 border border-slate-700 shadow-2xl divide-y divide-slate-800">
                      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-950/90 text-[11px] text-slate-400">
                        <span>Quick Pick User</span>
                        <button
                          type="button"
                          onClick={() => setShowUserDropdown(false)}
                          className="text-slate-400 hover:text-white"
                        >
                          Close
                        </button>
                      </div>
                      {matchedUsers.map((u) => (
                        <button
                          key={u.user_id}
                          type="button"
                          onClick={() => {
                            setTargetUserId(String(u.user_id));
                            setShowUserDropdown(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-800/80 transition flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-200 truncate">
                              {u.full_name || 'Anonymous'}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono truncate">
                              ID: {u.user_id}
                              {u.username && u.username !== 'No_username' ? ` • @${u.username}` : ''}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                              u.is_vip === 1
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {u.is_vip === 1 ? 'VIP' : 'User'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {selectedUser && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-violet-500/10 border border-violet-500/25 text-xs">
                  <div className="flex items-center gap-2 text-violet-200">
                    <UserCheck className="w-4 h-4 text-violet-400 shrink-0" />
                    <span className="font-semibold">{selectedUser.full_name || 'Anonymous'}</span>
                    {selectedUser.username && selectedUser.username !== 'No_username' && (
                      <span className="text-amber-300 font-mono">@{selectedUser.username}</span>
                    )}
                  </div>
                  <span className="text-slate-400 font-mono">
                    {selectedUser.phone && selectedUser.phone !== 'None' ? selectedUser.phone : 'No phone'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Media Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Content Type (የመልእክት አይነት)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'text', label: 'Text', icon: FileText },
                  { id: 'photo', label: 'Photo', icon: ImageIcon },
                  { id: 'video', label: 'Video', icon: Film },
                  { id: 'document', label: 'File', icon: Upload },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = mediaType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMediaType(item.id)}
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                        : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Media Upload / URL Input */}
          {mediaType !== 'text' && (
            <div className="space-y-3 p-3.5 sm:p-4 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Upload {mediaType} or Paste URL
                </label>
                {file && (
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Remove file
                  </button>
                )}
              </div>

              <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-slate-700 hover:border-amber-500/60 bg-slate-900/50 cursor-pointer transition text-center">
                <Upload className="w-6 h-6 text-amber-400" />
                <div className="text-xs sm:text-sm text-slate-200 font-medium">
                  {file ? (
                    <span className="text-emerald-400">
                      {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
                    </span>
                  ) : (
                    <span>
                      Tap to pick {mediaType} from phone or PC
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-500">
                  Max 4.2 MB direct upload (or paste URL / file_id below)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={
                    mediaType === 'photo'
                      ? 'image/*'
                      : mediaType === 'video'
                      ? 'video/*'
                      : '*/*'
                  }
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>

              <div>
                <input
                  type="text"
                  placeholder="Or paste HTTPS Media URL / Telegram file_id..."
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            </div>
          )}

          {/* Message / Caption Editor */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {mediaType === 'text' ? 'Message Text (መልእክት)' : 'Caption (መግለጫ - አማራጭ)'}
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => insertHtmlTag('<b>', '</b>')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                  title="Bold"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => insertHtmlTag('<i>', '</i>')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs italic text-slate-200"
                  title="Italic"
                >
                  I
                </button>
                <button
                  type="button"
                  onClick={() => insertHtmlTag('<code>', '</code>')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-mono text-amber-300"
                  title="Code"
                >
                  &lt;/&gt;
                </button>
                <button
                  type="button"
                  onClick={() => insertHtmlTag('<a href="https://">', '</a>')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-sky-300"
                  title="Link"
                >
                  Link
                </button>
              </div>
            </div>

            <textarea
              ref={textareaRef}
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                mode === 'message_user'
                  ? 'ለተጠቃሚው የሚላከውን መልእክት እዚህ ይጻፉ...'
                  : mode === 'post_channels'
                  ? 'ወደ ሁሉም VIP ቻናሎች የሚላከውን ጽሁፍ/መግለጫ እዚህ ይጻፉ...'
                  : 'ወደ ሁሉም የቦቱ ተጠቃሚዎች የሚላከውን መልእክት እዚህ ይጻፉ...'
              }
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500/60 resize-y"
            />

            {/* Quick Templates */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400" /> Quick Templates:
              </span>
              {QUICK_TEMPLATES[mode].map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setText(tpl.text)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-300 transition"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Extra Options */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-800/80">
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-300 select-none">
              <input
                type="checkbox"
                checked={includeAdminHeader}
                onChange={(e) => setIncludeAdminHeader(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-0"
              />
              <span>Include &quot;🔔 ከ Admin የተላከ መልእክት&quot; header</span>
            </label>

            <button
              type="button"
              onClick={() => setShowButtonFields((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 self-start sm:self-auto"
            >
              <Link2 className="w-3.5 h-3.5" />
              {showButtonFields ? 'Hide Inline Button' : '+ Add Inline Link Button'}
            </button>
          </div>

          {showButtonFields && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <input
                type="text"
                placeholder="Button Text (e.g. Join VIP)"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
              <input
                type="url"
                placeholder="https://t.me/..."
                value={buttonUrl}
                onChange={(e) => setButtonUrl(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          {/* Confirmation Modal Inline Box */}
          {confirmOpen && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-200 text-xs sm:text-sm">
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Confirm Broadcast</p>
                  <p className="text-amber-200/80 mt-0.5">
                    {mode === 'post_channels'
                      ? `ይህን ፖስት ወደ ሁሉም ${channelCount} VIP ቻናሎች ለመላክ እርግጠኛ ነዎት?`
                      : `ይህን መልእክት ለሁሉም ${users.length} የቦቱ ተጠቃሚዎች ለመላክ እርግጠኛ ነዎት?`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeSend}
                  className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
                >
                  Yes, Send Now
                </button>
              </div>
            </div>
          )}

          {/* Send Button */}
          <button
            type="button"
            disabled={sending}
            onClick={handlePrimarySubmit}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {sending
              ? `በመላክ ላይ... (${recipientCount} targets)`
              : mode === 'post_bot'
              ? `Post to Bot (${users.length} Users)`
              : mode === 'post_channels'
              ? `Post to All ${channelCount} VIP Channels`
              : mode === 'message_all'
              ? `Send Message to All Users (${users.length})`
              : 'Send Message to User'}
          </button>

          {/* Delivery Result Banner */}
          {result && (
            <div
              className={`p-4 rounded-xl border text-xs sm:text-sm space-y-2 ${
                result.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {result.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                )}
                <span>
                  {result.ok
                    ? 'መልእክቱ ተልኳል!'
                    : result.error || 'መልእክቱን መላክ አልተቻለም'}
                </span>
              </div>
              {typeof result.sent === 'number' && (
                <div className="flex flex-wrap gap-3 text-xs font-mono">
                  <span className="text-emerald-300">✅ Sent: {result.sent}</span>
                  <span className="text-rose-300">❌ Failed/Blocked: {result.failed || 0}</span>
                  <span className="text-slate-400">Total: {result.totalTargets || 0}</span>
                </div>
              )}
              {result.errors && result.errors.length > 0 && (
                <div className="mt-1 max-h-28 overflow-y-auto text-[11px] font-mono text-rose-300/90 bg-slate-950/60 p-2 rounded-lg">
                  {result.errors.map((err, i) => (
                    <div key={i}>{err}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Live Telegram Preview */}
        <div className="lg:col-span-5 rounded-2xl bg-slate-900/70 border border-slate-800 p-4 sm:p-5 space-y-3 shadow-xl lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Live Telegram Preview
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
              {mediaType.toUpperCase()}
            </span>
          </div>

          <div className="rounded-2xl bg-[#0e1621] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800/80">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 font-black text-xs flex items-center justify-center">
                W
              </div>
              <div>
                <div className="text-xs font-bold text-white">Wonde VIP Bot</div>
                <div className="text-[10px] text-sky-400">
                  {mode === 'post_channels'
                    ? `→ ${channelCount} VIP Channels`
                    : mode === 'message_user'
                    ? `→ User ${targetUserId || '...'}`
                    : `→ ${users.length} Subscribers`}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#182533] p-3 space-y-2.5 max-w-full overflow-hidden">
              {mediaType === 'photo' &&
                (filePreviewUrl || /^https?:\/\//i.test(mediaUrl.trim())) && (
                  <img
                    src={filePreviewUrl || mediaUrl.trim()}
                    alt="Preview"
                    className="w-full max-h-56 object-cover rounded-lg border border-slate-700/50"
                  />
                )}
              {mediaType === 'photo' &&
                !filePreviewUrl &&
                mediaUrl.trim() &&
                !/^https?:\/\//i.test(mediaUrl.trim()) && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/60 text-xs text-slate-200">
                    <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate font-mono">file_id: {mediaUrl.trim()}</span>
                  </div>
                )}
              {mediaType === 'video' &&
                (filePreviewUrl || /^https?:\/\//i.test(mediaUrl.trim())) && (
                  <video
                    src={filePreviewUrl || mediaUrl.trim()}
                    controls
                    className="w-full max-h-56 rounded-lg border border-slate-700/50 bg-black"
                  />
                )}
              {mediaType === 'video' &&
                !filePreviewUrl &&
                mediaUrl.trim() &&
                !/^https?:\/\//i.test(mediaUrl.trim()) && (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/60 text-xs text-slate-200">
                    <Film className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate font-mono">file_id: {mediaUrl.trim()}</span>
                  </div>
                )}
              {mediaType === 'document' && (file || mediaUrl) && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/60 text-xs text-slate-200">
                  <FileText className="w-5 h-5 text-amber-400 shrink-0" />
                  <span className="truncate">{file ? file.name : mediaUrl}</span>
                </div>
              )}

              <div className="text-xs sm:text-sm text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                {previewText || (
                  <span className="text-slate-500 italic">
                    የጻፉት መልእክት እዚህ በቀጥታ ይታያል...
                  </span>
                )}
              </div>

              {showButtonFields && buttonText.trim() && (
                <div className="pt-1">
                  <div className="w-full py-2 px-3 rounded-lg bg-[#2b5278] text-center text-xs font-semibold text-white truncate">
                    {buttonText}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
