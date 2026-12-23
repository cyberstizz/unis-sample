import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X, ChevronLeft, ChevronRight, Check, AlertCircle, Lock, Mail, Music,
  Headphones, Mic2, Camera, Search, Play, Pause, Globe, Heart, Coins, Repeat,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from './components/axiosInstance';
import { JURISDICTION_IDS, GENRE_IDS, CANONICAL_GENRES } from './utils/idMappings';
import useModalA11y from './hooks/useModalA11y'; // ★ a11y: Escape close, focus trap, focus restore
import buildUrl from './utils/buildUrl';         // ★ canonical media URL builder (R2→CDN rewrite)
import SoundDiscoveryFields from './SoundDiscoveryFields';
import RightsConfirm from './RightsConfirm';
import { getSignupCampaign } from './utils/signupCampaign';
import { cleanReferral, getStoredReferral, joinLink } from './utils/referralLink';
import HarlemCheckSheet from './components/HarlemCheckSheet';
import CharLimit from './components/CharLimit';
import { useFeedback } from './context/FeedbackContext';
import {
  EMPTY_DISCOVERY, isDiscoveryComplete, discoveryProblem, toDiscoveryPayload,
  describeDiscovery, useTaxonomy,
} from './utils/taxonomy';
import './createAccountWizard.scss';
// The themed logo (the remastered one, utils/themeLogo), so it repaints with
// the color picker.
import { themeLogo } from './utils/themeLogo';
import { nameOf, artistNameProblem, ARTIST_NAME_MAX } from './utils/displayName';


// ============================================
// File Validation Config
// ============================================

const FILE_LIMITS = {
  photo: {
    maxSize: 5 * 1024 * 1024, // 5MB
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
    sizeLabel: '5MB',
    typeLabel: 'PNG, JPG, or WebP',
  },
  audio: {
    maxSize: 50 * 1024 * 1024, // 50MB
    allowedTypes: ['audio/mpeg', 'audio/wav', 'audio/flac', 'audio/mp3', 'audio/x-wav', 'audio/x-flac', 'audio/ogg', 'audio/aac', 'audio/x-m4a', 'audio/mp4'],
    allowedExtensions: ['.mp3', '.wav', '.flac', '.ogg', '.aac', '.m4a'],
    sizeLabel: '50MB',
    typeLabel: 'MP3, WAV, or FLAC',
  },
};

/**
 * Validates a file against size and type constraints.
 * Returns { valid: true } or { valid: false, error: string }
 */
const validateFile = (file, limitKey) => {
  const limits = FILE_LIMITS[limitKey];
  if (!limits) return { valid: true };

  // Type check — use MIME type first, fall back to extension
  const mimeOk = file.type && limits.allowedTypes.includes(file.type.toLowerCase());
  const extOk = limits.allowedExtensions.some(ext =>
    file.name.toLowerCase().endsWith(ext)
  );

  if (!mimeOk && !extOk) {
    return {
      valid: false,
      error: `Unsupported file type. Please choose a ${limits.typeLabel} file.`,
    };
  }

  // Size check
  if (file.size > limits.maxSize) {
    const actualSize = formatFileSize(file.size);
    return {
      valid: false,
      error: `This file is ${actualSize} — please choose one under ${limits.sizeLabel}.`,
    };
  }

  return { valid: true };
};


// ============================================
// Submit Phase Labels
// ============================================

const SUBMIT_PHASE_MESSAGES = {
  'uploading-photo': 'Uploading your photo…',
  'creating-account': 'Creating your account…',
  'logging-in': 'Setting things up…',
  'uploading-song': 'Uploading your debut track…',
};


  // ★ mirrors VALID_THEMES + theme.scss primaries
  const THEME_OPTIONS = [
    { id: 'blue',   label: 'Blue',   color: '#163387' },
    { id: 'orange', label: 'Orange', color: '#C44B0A' },
    { id: 'red',    label: 'Red',    color: '#B51C24' },
    { id: 'green',  label: 'Green',  color: '#0F7A3E' },
    { id: 'purple', label: 'Purple', color: '#4A1A8C' },
    { id: 'yellow', label: 'Yellow', color: '#C49A0A' },
    { id: 'dianna', label: 'Dianna', color: '#C8A84B' },
  ];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// Starter lines for the listener bio (tapping one fills the box to finish).
const BIO_STARTERS = ['What I’m playing right now… ', 'My Harlem… ', 'An artist everyone should hear… '];

// ============================================
// Utilities
// ============================================

const pad2 = (n) => String(n).padStart(2, '0');

// Month / Day / Year boxes → 'YYYY-MM-DD', or '' until it's a real date.
const buildDob = (m, d, y) => {
  const mm = Number(m); const dd = Number(d); const yy = Number(y);
  if (!mm || !dd || !/^\d{4}$/.test(String(y)) || yy < 1900) return '';
  const date = new Date(yy, mm - 1, dd);
  if (date.getFullYear() !== yy || date.getMonth() !== mm - 1 || date.getDate() !== dd) return '';
  if (date > new Date()) return '';
  return `${yy}-${pad2(mm)}-${pad2(dd)}`;
};

// Whole years since an ISO date, or null.
const ageFrom = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const today = new Date();
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
};

const debounce = (func, wait) => {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
};

const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};


// ============================================
// Component
// ============================================

// `prelaunch` (optional, default false): used by the pre-launch Coming soon
// page. It only changes the two finish screens — nobody can log in before
// launch, so they say "we'll email you" and their button closes the wizard
// (calling onSuccess) instead of sending people to /login.
const CreateAccountWizard = ({ show, onClose, onSuccess, prelaunch = false, initialReferralCode = '' }) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [stepDirection, setStepDirection] = useState('forward');
  const navigate = useNavigate();
  const feedback = useFeedback();
  const [showHarlemCheck, setShowHarlemCheck] = useState(false);

  // Pre-launch finish: hand control back to the Coming soon page.
  const finishPrelaunch = () => {
    if (onSuccess) onSuccess();
    else onClose();
  };
  
  const [formData, setFormData] = useState({
    referralCode: '',
    referrerUsername: '',
    username: '',
    displayName: '',   // artist name, spaces allowed (artists only)
    email: '',
    password: '',
    dateOfBirth: '',              // built from the three birthday boxes
    dobMonth: '',
    dobDay: '',
    dobYear: '',
    jurisdictionId: '',
    jurisdictionName: '',
    role: '',
    listenerPhotoFile: null,
    listenerPhotoPreview: null,
    bio: '',
    artistPhotoFile: null,
    artistPhotoPreview: null,
    genreId: '',
    songTitle: '',
    songFile: null,
    songFileName: '',
    songArtworkFile: null,
    songArtworkPreview: null,
    // The debut song's rights box (Terms 3.6). The server refuses the upload without it.
    songRightsConfirmed: false,
    supportedArtistId: null,
    supportedArtistName: '',
    agreedToTerms: false,
    agreedToArtistTerms: false,
    address: '',
    detectingLocation: false,
    detectedCoords: null,
    showWaitlistPrompt: false,
    // The Harlem honesty check: which area the person confirmed they live in.
    attestedJurisdictionId: '',
    gender: '',              
    themePreference: 'blue', 
  });
  
  const [validation, setValidation] = useState({
    referralCode: { checking: false, valid: null, message: '' },
    username: { checking: false, valid: null, message: '' },
    email: { checking: false, valid: null, message: '' },
    password: { valid: null, message: '' },
  });

  // ========== NEW: File error state (inline per upload zone) ==========
  const [fileErrors, setFileErrors] = useState({
    listenerPhoto: '',
    artistPhoto: '',
    songFile: '',
    songArtwork: '',
  });

  const setFileError = (key, message) => {
    setFileErrors(prev => ({ ...prev, [key]: message }));
  };

  const clearFileError = (key) => {
    setFileErrors(prev => ({ ...prev, [key]: '' }));
  };
  
  // ========== NEW: Submit phase tracking ==========
  const [submitPhase, setSubmitPhase] = useState(null);
  const [partialSuccess, setPartialSuccess] = useState(false);
  // partialSuccess = account created but song upload failed
  
  const [artists, setArtists] = useState([]);
  const [artistsLoading, setArtistsLoading] = useState(false);
  const [artistSearch, setArtistSearch] = useState('');
  const [artistFilter, setArtistFilter] = useState('all');
  
  const [playingArtistId, setPlayingArtistId] = useState(null);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewSongs, setPreviewSongs] = useState({});   // userId → their default song, once fetched
  const [audioProgress, setAudioProgress] = useState(0);
  const audioRef = useRef(null);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [songIsrc, setSongIsrc] = useState('');
  const [showIsrc, setShowIsrc] = useState(false);  // the optional ISRC box opens on request
  // Debut song's subgenre / mood / language (required by the backend)
  const [songDiscovery, setSongDiscovery] = useState(EMPTY_DISCOVERY);
  const { taxonomy } = useTaxonomy();
  const contentRef = useRef(null);

  const [, setVerificationSent] = useState(false);  
  const [verificationEmail, setVerificationEmail] = useState(''); 
  // The new member's own invite code, shown on the finish screen. Before
  // launch nobody can sign in, so this and the confirm email are the only
  // places they can get it.
  const [myCode, setMyCode] = useState('');

  // ★ a11y: modal shell ref + Escape/focus-trap/focus-restore hook.
  // Guarded by `show` so the trap is only active while the wizard is open.
  const modalRef = useRef(null);
  useModalA11y({ active: show, onClose, modalRef });
  const titleId = 'create-account-wizard-title'; // ★ aria-labelledby target

  // Step configuration
  const getSteps = () => {
    const baseSteps = [
      { id: 'welcome', title: 'Your invite' },
      { id: 'basicInfo', title: 'Your account' },
      { id: 'location', title: 'Your area' },
      { id: 'role', title: 'How you’ll use Unis' },
    ];
    
    if (formData.role === 'artist') {
      return [
        ...baseSteps,
        { id: 'artistProfile', title: 'Artist profile' },
        { id: 'songUpload', title: 'Debut track' },
        { id: 'supportArtist', title: 'Your artist' },
        { id: 'review', title: 'Review' },
      ];
    }
    
    return [
      ...baseSteps,
      // Photo + bio are one step (it used to be two).
      { id: 'listenerProfile', title: 'Your profile' },
      { id: 'supportArtist', title: 'Your artist' },
      { id: 'review', title: 'Review' },
    ];
  };
  
  const steps = getSteps();
  const totalSteps = steps.length;
  const currentStepData = steps[currentStep - 1];
  
  const updateForm = (key, value) => {
    setFormData(prev => ({ ...prev, [key]: value }));
  };
  
  const updateValidation = (key, data) => {
    setValidation(prev => ({ ...prev, [key]: { ...prev[key], ...data } }));
  };


  // ============================================
  // File Handlers — Layer 1: Validate at selection
  // ============================================

  const handleListenerPhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    clearFileError('listenerPhoto');
    const result = validateFile(file, 'photo');

    if (!result.valid) {
      setFileError('listenerPhoto', result.error);
      // Reset the input so the same file can be re-selected after fixing
      e.target.value = '';
      return;
    }

    updateForm('listenerPhotoFile', file);
    const reader = new FileReader();
    reader.onload = () => updateForm('listenerPhotoPreview', reader.result);
    reader.readAsDataURL(file);
  };

  const handleArtistPhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    clearFileError('artistPhoto');
    const result = validateFile(file, 'photo');

    if (!result.valid) {
      setFileError('artistPhoto', result.error);
      e.target.value = '';
      return;
    }

    updateForm('artistPhotoFile', file);
    const reader = new FileReader();
    reader.onload = () => updateForm('artistPhotoPreview', reader.result);
    reader.readAsDataURL(file);
  };

  const handleSongFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    clearFileError('songFile');
    const result = validateFile(file, 'audio');

    if (!result.valid) {
      setFileError('songFile', result.error);
      e.target.value = '';
      return;
    }

    updateForm('songFile', file);
    updateForm('songFileName', file.name);
  };

  const handleSongArtworkChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    clearFileError('songArtwork');
    const result = validateFile(file, 'photo');

    if (!result.valid) {
      setFileError('songArtwork', result.error);
      e.target.value = '';
      return;
    }

    updateForm('songArtworkFile', file);
    const reader = new FileReader();
    reader.onload = () => updateForm('songArtworkPreview', reader.result);
    reader.readAsDataURL(file);
  };

  
  // ============================================
  // Validation functions
  // ============================================

  const validateReferralCode = useCallback(
    debounce(async (code) => {
      if (!code || code.length < 3) {
        updateValidation('referralCode', { checking: false, valid: null, message: '' });
        return;
      }
      
      updateValidation('referralCode', { checking: true, valid: null, message: '' });
      
      try {
        const response = await apiCall({
          url: `/v1/users/validate-referral/${encodeURIComponent(code)}`,
          method: 'get',
          useCache: false, // ★ availability is liveness-sensitive — never serve a stale result
        });
        
        if (response.data?.valid) {
          updateValidation('referralCode', {
            checking: false,
            valid: true,
            message: `Referred by ${response.data.referrerUsername}`,
          });
          updateForm('referrerUsername', response.data.referrerUsername);
        } else {
          updateValidation('referralCode', {
            checking: false,
            valid: false,
            message: 'That code doesn’t match anyone. Check the spelling and try again.',
          });
        }
      } catch (err) {
        console.error('[wizard] referral validation failed:', err);
        updateValidation('referralCode', {
          checking: false,
          valid: false,
          message: 'We couldn’t check that code right now. Try again in a moment.',
        });
      }
    }, 500),
    []
  );

  // A code from the link they arrived on (/join/CODE or ?ref=CODE) is filled
  // in and checked as soon as the form opens, so nobody has to type it.
  const [codeFromLink, setCodeFromLink] = useState(false);
  const [editingCode, setEditingCode] = useState(false);
  useEffect(() => {
    if (!show || formData.referralCode) return;
    const code = cleanReferral(initialReferralCode) || getStoredReferral();
    if (code.length < 3) return;
    updateForm('referralCode', code);
    setCodeFromLink(true);
    validateReferralCode(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, initialReferralCode]);
  
  const validateUsername = useCallback(
    debounce(async (username) => {
      if (!username || username.length < 3) {
        updateValidation('username', {
          checking: false,
          valid: null,
          message: username ? 'At least 3 characters.' : '',
        });
        return;
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(username)) {
        updateValidation('username', {
          checking: false,
          valid: false,
          message: 'Only letters, numbers and underscores.',
        });
        return;
      }
      
      updateValidation('username', { checking: true, valid: null, message: '' });
      
      try {
        const response = await apiCall({
          url: `/v1/users/check-username?username=${encodeURIComponent(username)}`,
          method: 'get',
          useCache: false, // ★ availability is liveness-sensitive
        });
        
        updateValidation('username', {
          checking: false,
          valid: response.data?.available !== false,
          message: response.data?.available === false
            ? `@${username} is taken. Try adding a number or an underscore.`
            : '',
        });
      } catch (err) {
        // Fail open (don't block signup on a check outage); register 409 is the backstop.
        console.error('[wizard] username availability check failed:', err);
        updateValidation('username', { checking: false, valid: true, message: '' });
      }
    }, 500),
    []
  );
  
  const validateEmail = useCallback(
    debounce(async (email) => {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      
      if (!email) {
        updateValidation('email', { checking: false, valid: null, message: '' });
        return;
      }
      
      if (!emailRegex.test(email)) {
        updateValidation('email', {
          checking: false,
          valid: false,
          message: 'Enter a valid email address.',
        });
        return;
      }
      
      updateValidation('email', { checking: true, valid: null, message: '' });
      
      try {
        const response = await apiCall({
          url: `/v1/users/check-email?email=${encodeURIComponent(email)}`,
          method: 'get',
          useCache: false, // ★ availability is liveness-sensitive
        });
        
        updateValidation('email', {
          checking: false,
          valid: response.data?.available !== false,
          message: response.data?.available === false ? 'This email already has a Unis account.' : '',
        });
      } catch (err) {
        // Fail open; register 409 is the backstop.
        console.error('[wizard] email availability check failed:', err);
        updateValidation('email', { checking: false, valid: true, message: '' });
      }
    }, 500),
    []
  );
  
  const validatePassword = (password) => {
    if (!password) {
      updateValidation('password', { valid: null, message: '' });
      return;
    }
    
    if (password.length < 8) {
      updateValidation('password', { valid: false, message: 'At least 8 characters' });
      return;
    }
    
    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    
    if (hasUpper && hasLower && hasNumber) {
      updateValidation('password', { valid: true, message: 'Strong' });
    } else {
      updateValidation('password', { valid: true, message: 'Add upper and lower case letters and a number to make it stronger' });
    }
  };

  // One password field with Show instead of a Confirm field.
  const [showPassword, setShowPassword] = useState(false);

  // Birthday boxes: keep dateOfBirth in step with them.
  const setDob = (part, value) => {
    setFormData((prev) => {
      const next = { ...prev, [part]: value };
      next.dateOfBirth = buildDob(next.dobMonth, next.dobDay, next.dobYear);
      return next;
    });
  };
  
  // Load artists
  useEffect(() => {
    if (currentStepData?.id === 'supportArtist' && artists.length === 0) {
      loadArtists();
    }
  }, [currentStepData?.id]);
  
  const loadArtists = async () => {
    setArtistsLoading(true);
    try {
      const response = await apiCall({ url: '/v1/users/artists/active' });
      setArtists(response.data || []);
    } catch (err) {
      console.error('[wizard] failed to load active artists:', err);
      setError('Could not load artists');
    } finally {
      setArtistsLoading(false);
    }
  };
  
  const filteredArtists = artists.filter(artist => {
    const matchesSearch = !artistSearch || 
      (nameOf(artist).toLowerCase().includes(artistSearch.toLowerCase()) || artist.username?.toLowerCase().includes(artistSearch.toLowerCase()));
    const matchesFilter = artistFilter === 'all' || 
      artist.jurisdiction?.jurisdictionId === artistFilter;
    return matchesSearch && matchesFilter;
  });
  
  // Audio player
  const playArtistPreview = async (artist) => {
      if (!artist.defaultSongId) return;
      
      // Same artist: pause or carry on.
      if (playingArtistId === artist.userId) {
        const audio = audioRef.current;
        if (audio) {
          if (audio.paused) audio.play()?.catch?.(() => {});
          else audio.pause();
        }
        setPreviewPaused((p) => !p);
        return;
      }
      
      try {
        const response = await apiCall({ url: `/v1/users/${artist.userId}/default-song` });
        if (response.data) {
          setPreviewSongs((prev) => ({ ...prev, [artist.userId]: response.data }));
        }
        
        if (response.data?.fileUrl && audioRef.current) {
          const audioUrl = buildUrl(response.data.fileUrl); // ★ canonical URL builder (R2 rewrite + safe-encode)
          
          audioRef.current.src = audioUrl;
          audioRef.current.play().catch(err => {
            console.error('Audio playback failed:', err);
            setError('Could not play audio preview');
          });
          setPlayingArtistId(artist.userId);
          setPreviewPaused(false);
          setAudioProgress(0);
        }
      } catch (err) {
        console.error('Could not load preview:', err);
      }
    };
  
  // Preview progress and reset-on-end are handled by onTimeUpdate/onEnded on
  // the <audio> element itself (QA finding 10c: the old mount-time effect ran
  // before the element existed, so neither ever worked).
  const handlePreviewTime = (e) => {
    const audio = e.currentTarget;
    if (audio.duration) setAudioProgress((audio.currentTime / audio.duration) * 100);
  };
  const handlePreviewEnded = () => {
    setPlayingArtistId(null);
    setPreviewPaused(false);
    setAudioProgress(0);
  };

  // Leaving the artist step stops the preview.
  useEffect(() => {
    if (currentStepData?.id !== 'supportArtist' && playingArtistId) {
      audioRef.current?.pause?.();
      setPlayingArtistId(null);
      setPreviewPaused(false);
      setAudioProgress(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStepData?.id]);
  
  
  // ============================================
  // Step validation — fixed: single basicInfo case with DOB
  // ============================================

  const canProceed = () => {
    switch (currentStepData?.id) {
      case 'welcome':
        return validation.referralCode.valid === true;

      case 'basicInfo': {
        const age = ageFrom(formData.dateOfBirth);
        return (
          formData.username.length >= 3 &&
          validation.username.valid !== false &&
          validation.email.valid !== false &&
          !!formData.email &&
          formData.password.length >= 8 &&
          age !== null && age >= 13
        );
      }

      case 'location':
        return !!formData.jurisdictionId;
      case 'role':
        return !!formData.role;
      case 'artistProfile':
        return formData.artistPhotoFile && formData.genreId && !artistNameProblem(formData.displayName);
      case 'songUpload':
        return formData.songTitle.trim() && formData.songFile && formData.songArtworkFile
          && isDiscoveryComplete(songDiscovery);
      case 'listenerProfile':
        return true; // photo and bio are both optional: they can be added later
      case 'supportArtist':
        return !!formData.supportedArtistId;
      case 'review':
        return formData.role === 'artist' 
          ? formData.agreedToTerms && formData.agreedToArtistTerms
          : formData.agreedToTerms;
      default:
        return true;
    }
  };
  
  // The debut song's rights box: Continue stays clickable so that pressing it
  // unticked explains why the song can't go up, instead of a dead button.
  const [showSongRightsAlert, setShowSongRightsAlert] = useState(false);

  // Navigation
  const goNext = () => {
    if (currentStepData?.id === 'songUpload' && !formData.songRightsConfirmed) {
      setShowSongRightsAlert(true);
      return;
    }
    // One honest answer before leaving "Your Hood": asked once per area picked.
    if (currentStepData?.id === 'location' && formData.jurisdictionId
        && formData.attestedJurisdictionId !== formData.jurisdictionId) {
      setShowHarlemCheck(true);
      return;
    }
    if (currentStep < totalSteps) {
      setStepDirection('forward');
      setCurrentStep(prev => prev + 1);
      setError('');
    }
  };
  
  const goBack = () => {
    if (currentStep > 1) {
      setStepDirection('back');
      setCurrentStep(prev => prev - 1);
      setError('');
    }
  };

  // "Find" on the area step: checked on the server (US Census geocoder), so
  // home addresses never go from the browser to a third party. The address
  // isn't stored.
  const findArea = async () => {
    if (!formData.address) return;
    setError('');
    updateForm('showWaitlistPrompt', false);
    updateForm('detectingLocation', true);
    try {
      const res = await apiCall({
        url: '/v1/waitlist/home-area',
        method: 'post',
        data: { address: formData.address },
        useCache: false,
      });
      const r = res?.data || {};
      if (!r.found) {
        setError('We couldn’t find that address. Try adding the city and ZIP, or choose your area below.');
        return;
      }
      if (!r.inHarlem) {
        updateForm('showWaitlistPrompt', true);
        return;
      }
      updateForm('jurisdictionId', JURISDICTION_IDS[r.area]);
      updateForm('jurisdictionName', r.areaName);
    } catch (err) {
      console.error('[wizard] home-area lookup failed:', err?.response?.status, err?.message);
      setError(err?.response?.data?.error
        || 'We couldn’t check that address right now. Choose your area below instead.');
    } finally {
      updateForm('detectingLocation', false);
    }
  };

  // Out-of-towners go to the visitor sign-up with their referral code, so
  // whoever told them about Unis still gets the credit.
  const goToVisitorSignup = () => {
    const code = cleanReferral(formData.referralCode);
    onClose();
    navigate(`/waitlist/join${code ? `?ref=${encodeURIComponent(code)}` : ''}`);
  };

  const confirmHome = () => {
    updateForm('attestedJurisdictionId', formData.jurisdictionId);
    setShowHarlemCheck(false);
    feedback.success(`Welcome home, ${formData.jurisdictionName}.`);
    if (currentStep < totalSteps) {
      setStepDirection('forward');
      setCurrentStep(prev => prev + 1);
      setError('');
    }
  };


  // Each step starts at the top.
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [currentStep]);

  // Desktop gets the split layout with the step list.
  const wideQuery = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(min-width: 900px)') : null);
  const [isWide, setIsWide] = useState(() => !!wideQuery()?.matches);
  useEffect(() => {
    const mq = wideQuery();
    if (!mq || typeof mq.addEventListener !== 'function') return undefined;
    const on = (e) => setIsWide(!!e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Jump back to a step from Review's Edit buttons.
  const goToStep = (id) => {
    const index = steps.findIndex((st) => st.id === id);
    if (index < 0) return;
    setStepDirection('back');
    setCurrentStep(index + 1);
    setError('');
  };

  // ============================================
  // Submit — Layer 2 & 3: phased progress + specific errors
  // ============================================

const handleSubmit = async () => {
    setLoading(true);
    setError('');
    setSubmitPhase(null);
    setPartialSuccess(false);

    try {
      let photoUrl = null;

      // ---- Phase 1: Photo upload (anonymous endpoint) ----
      const photoFile = formData.role === 'artist'
        ? formData.artistPhotoFile
        : formData.listenerPhotoFile;

      if (photoFile) {
        setSubmitPhase('uploading-photo');
        try {
          const photoFormData = new FormData();
          photoFormData.append('photo', photoFile);
          const photoResponse = await apiCall({
            url: '/v1/users/profile/photo',
            method: 'patch',
            data: photoFormData,
          });
          photoUrl = photoResponse.data?.photoUrl;
        } catch (photoErr) {
          const status = photoErr.response?.status;
          const serverMsg = photoErr.response?.data?.message || '';
          console.error('[wizard] photo upload failed:', { status, serverMsg, err: photoErr });
          let userMessage;
          if (status === 413 || serverMsg.toLowerCase().includes('size') || serverMsg.toLowerCase().includes('large')) {
            userMessage = `Your photo couldn't be uploaded — it's too large. Please go back to the photo step and choose a file under ${FILE_LIMITS.photo.sizeLabel}.`;
          } else if (status === 415 || serverMsg.toLowerCase().includes('type') || serverMsg.toLowerCase().includes('format')) {
            userMessage = `Your photo format isn't supported. Please go back and choose a ${FILE_LIMITS.photo.typeLabel} file.`;
          } else if (status === 408 || photoErr.code === 'ECONNABORTED') {
            userMessage = 'The photo upload timed out — your connection may be slow. Please try again or choose a smaller image.';
          } else {
            userMessage = `Your photo couldn't be uploaded (${serverMsg || 'server error'}). Please go back and try a different image, or try again in a moment.`;
          }
          setError(userMessage);
          setSubmitPhase(null);
          setLoading(false);
          return;
        }
      }

      // ---- Phase 2: Account registration (creates an UNVERIFIED account) ----
      setSubmitPhase('creating-account');

      const registerPayload = {
        username: formData.username,
        displayName: formData.role === 'artist' ? (formData.displayName.trim().replace(/\s+/g, ' ') || null) : null,
        email: formData.email,
        password: formData.password,
        role: formData.role,
        jurisdictionId: formData.jurisdictionId,
        homeAttested: formData.attestedJurisdictionId === formData.jurisdictionId,
        supportedArtistId: formData.supportedArtistId,
        referralCode: formData.referralCode,
        bio: formData.bio || null,
        genreId: formData.role === 'artist' ? formData.genreId : null,
        photoUrl: photoUrl,
        dateOfBirth: formData.dateOfBirth || null,
        gender: formData.gender || null,                      // ★ now collected
        themePreference: formData.themePreference || 'blue',  // ★ honors the picker
        signupCampaign: getSignupCampaign(),                  // campaign link this visitor came from, if any
      };

      let reg;
      try {
        const registerResponse = await apiCall({
          url: '/v1/users/register',
          method: 'post',
          data: registerPayload,
        });
        reg = registerResponse.data; // { userId, role, signupToken, emailVerificationSent, referralCode }
        setMyCode(reg?.referralCode || '');
      } catch (regErr) {
        const serverMsg = regErr.response?.data?.message || '';
        const status = regErr.response?.status;
        console.error('[wizard] registration failed:', { status, serverMsg, err: regErr });
        let userMessage;
        if (status === 409 || serverMsg.toLowerCase().includes('already') || serverMsg.toLowerCase().includes('taken') || serverMsg.toLowerCase().includes('exists')) {
          userMessage = 'An account with this email or username already exists. Please go back and use different credentials.';
        } else if (serverMsg) {
          userMessage = `Account creation failed: ${serverMsg}`;
        } else {
          userMessage = 'Account creation failed due to a server error. Please try again in a moment.';
        }
        setError(userMessage);
        setSubmitPhase(null);
        setLoading(false);
        return;
      }

      // ---- Phase 3: Artist debut song (token-authorized, NO login) ----
      if (formData.role === 'artist' && formData.songFile) {
        if (!reg.signupToken) {
          console.warn('[wizard] account created but no signupToken returned; deferring debut-song upload to dashboard', { userId: reg.userId });
          setPartialSuccess(true);
          setVerificationEmail(formData.email);
          setError("Your account was created, but we couldn't prepare the song upload. You can add your debut track from your dashboard after verifying your email.");
          setSubmitPhase(null);
          setLoading(false);
          return;
        }

        setSubmitPhase('uploading-song');
        try {
          const songData = {
            title: formData.songTitle,
            genreId: formData.genreId,
            jurisdictionId: formData.jurisdictionId,
            isrc: songIsrc || null,
            ...toDiscoveryPayload(songDiscovery),
            rightsConfirmed: formData.songRightsConfirmed === true,
          };
          const songFormData = new FormData();
          songFormData.append('song', JSON.stringify(songData));
          songFormData.append('file', formData.songFile);
          if (formData.songArtworkFile) {
            songFormData.append('artwork', formData.songArtworkFile);
          }

          await apiCall({
            url: `/v1/media/signup-song?signupToken=${encodeURIComponent(reg.signupToken)}`,
            method: 'post',
            data: songFormData,
          });
        } catch (songErr) {
          const serverMsg = songErr.response?.data?.message || '';
          const status = songErr.response?.status;
          console.error('[wizard] debut-song upload failed (account already created):', { status, serverMsg, err: songErr });
          setPartialSuccess(true);
          setVerificationEmail(formData.email);
          let detail;
          if (status === 413 || serverMsg.toLowerCase().includes('size') || serverMsg.toLowerCase().includes('large')) {
            detail = 'The audio file was too large.';
          } else if (serverMsg) {
            detail = serverMsg;
          } else {
            detail = 'a server error occurred';
          }
          setError(`Your account was created! However, your song couldn't be uploaded (${detail}). You can upload it from your dashboard after verifying your email.`);
          setSubmitPhase(null);
          setLoading(false);
          return;
        }
      }

      // ---- All phases succeeded — account created, verification email sent ----
      console.info('[wizard] account created (unverified); verification email sent', { role: reg.role, userId: reg.userId, songUploaded: formData.role === 'artist' && !!formData.songFile });
      setVerificationEmail(formData.email);   // ★
      setVerificationSent(true);              // ★
      setSubmitPhase(null);
      setSuccess(true);
      // No auto-login: the user must verify before they can sign in.
    } catch (err) {
      console.error('[wizard] unexpected submit failure:', err);
      setSubmitPhase(null);
      setError(err.response?.data?.message || 'Something unexpected went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };
      
  if (!show) return null;

  // ============================================
  // Render helpers
  // ============================================

  const theme = formData.themePreference || 'blue';
  const logo = themeLogo(theme);
  const done = success || partialSuccess;
  const isArtist = formData.role === 'artist';
  const age = ageFrom(formData.dateOfBirth);
  const dobComplete = formData.dobMonth && formData.dobDay && String(formData.dobYear).length === 4;
  const areaKey = formData.jurisdictionId === JURISDICTION_IDS['downtown-harlem'] ? 'downtown'
    : formData.jurisdictionId === JURISDICTION_IDS['uptown-harlem'] ? 'uptown' : null;
  const genreName = CANONICAL_GENRES.find((g) => GENRE_IDS[g] === formData.genreId) || '';
  const cap = (w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : '');

  const Check16 = () => <Check size={15} strokeWidth={3} aria-hidden="true" />;

  // Message under a field. tone: 'error' | 'ok' | 'warn' | undefined
  const Msg = ({ id, tone, children }) => (children ? (
    <div id={id} className={`caw-msg${tone ? ` is-${tone}` : ''}`} role={tone === 'error' ? 'alert' : undefined}>
      {tone === 'error' && <AlertCircle size={15} aria-hidden="true" />}
      <span>{children}</span>
    </div>
  ) : null);

  const fileError = (key) => fileErrors[key] ? <Msg tone="error">{fileErrors[key]}</Msg> : null;

  // Step header: kicker, headline with a serif accent word, and the one-line why.
  const Head = ({ title, accent, after = '', why }) => (
    <div className="caw-head">
      <div className="caw-kicker">Step {currentStep} of {totalSteps} · {currentStepData?.title}</div>
      <h2 className="caw-title">{title} <em>{accent}</em>{after}</h2>
      {why && <p className="caw-why">{why}</p>}
    </div>
  );

  const pwChecks = [
    formData.password.length >= 8,
    /[A-Z]/.test(formData.password) && /[a-z]/.test(formData.password),
    /[0-9]/.test(formData.password),
  ];
  const pwLevel = formData.password ? pwChecks.filter(Boolean).length : 0;

  // ============================================
  // Steps
  // ============================================

  const renderWelcome = () => {
    const ref = validation.referralCode;
    const invited = codeFromLink && !editingCode && ref.valid !== false;
    if (invited) {
      return (
        <>
          <img className="caw-logo" src={logo} alt="Unis" />
          <Head title="You’re" accent="in." why="Unis grows by invitation, one neighbor at a time. Your code came with your link, so it’s already filled in." />
          <div className="caw-card caw-invite">
            <div className="caw-invite__who">
              <span className="caw-invite__avatar" aria-hidden="true">
                {(formData.referrerUsername || '?').charAt(0).toUpperCase()}
              </span>
              <div>
                <div className="caw-note">Invited by</div>
                <div className="caw-invite__name">
                  {ref.checking || !formData.referrerUsername ? 'Checking your invite…' : `@${formData.referrerUsername}`}
                </div>
              </div>
            </div>
            <div className="caw-invite__code">
              <div>
                <div className="caw-label-sm">Invite code</div>
                <div className="caw-invite__value">{formData.referralCode}</div>
              </div>
              {ref.valid === true && <span className="caw-ok-dot" role="img" aria-label="Code checks out"><Check16 /></span>}
            </div>
            {ref.valid === true && <div className="caw-note">Your sign-up is credited to @{formData.referrerUsername}.</div>}
          </div>
          <button type="button" className="caw-link" onClick={() => setEditingCode(true)}>Use a different code</button>
          {renderVisitorLink()}
        </>
      );
    }
    return (
      <>
        <img className="caw-logo" src={logo} alt="Unis" />
        <Head title="Got an" accent="invite?" why="Unis grows by invitation, one neighbor at a time. Enter the code you were given." />
        <label className={`caw-field${ref.valid === true ? ' is-ok' : ref.valid === false ? ' is-bad' : ''}`}>
          <span>Invite code</span>
          <div className="caw-field__row">
            <input
              id="wizard-referral"
              type="text"
              placeholder="e.g. HARLEM-JOHN-X7K2"
              autoComplete="off"
              value={formData.referralCode}
              onChange={(e) => {
                const value = e.target.value.toUpperCase();
                updateForm('referralCode', value);
                validateReferralCode(value);
              }}
              aria-invalid={ref.valid === false}
              aria-describedby="wizard-referral-msg"
            />
            {ref.checking && <span className="caw-spin" aria-label="Checking" />}
            {ref.valid === true && <span className="caw-ok-dot" aria-hidden="true"><Check16 /></span>}
          </div>
        </label>
        <Msg id="wizard-referral-msg" tone={ref.valid ? 'ok' : 'error'}>{ref.message}</Msg>
        <div className="caw-card caw-card--soft">
          <b>No code?</b> <span className="caw-note">Ask anyone on Unis for theirs, or use the code on a Unis poster in a Harlem shop.</span>
        </div>
        {renderVisitorLink()}
      </>
    );
  };

  const renderVisitorLink = () => (
    <button type="button" className="caw-card caw-visitor" onClick={goToVisitorSignup}>
      <Globe size={22} aria-hidden="true" />
      <span>Not from Harlem? <b>Join as a visitor</b> and help open your city.</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );

  const renderBasicInfo = () => {
    const u = validation.username;
    const e = validation.email;
    const p = validation.password;
    let dobMsg = null;
    if (dobComplete && !formData.dateOfBirth) dobMsg = <Msg tone="error">That isn’t a real date. Check the day and month.</Msg>;
    else if (age !== null && age < 13) dobMsg = <Msg tone="error">You need to be 13 or older to join Unis.</Msg>;
    else if (age !== null && age < 18) dobMsg = <Msg tone="warn">You’re under 18, so explicit songs are hidden on your account.</Msg>;
    return (
      <>
        <Head title="Claim your" accent="name." why="How you sign in, and how people on Unis find you." />
        <div className="caw-stack">
          <div>
            <label className={`caw-field${u.valid === true ? ' is-ok' : u.valid === false ? ' is-bad' : ''}`}>
              <span>Username</span>
              <div className="caw-field__row">
                <b className="caw-at" aria-hidden="true">@</b>
                <input
                  id="wizard-username"
                  type="text"
                  placeholder="yourname"
                  autoComplete="username"
                  value={formData.username}
                  onChange={(ev) => {
                    const value = ev.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
                    updateForm('username', value);
                    validateUsername(value);
                  }}
                  aria-invalid={u.valid === false}
                  aria-describedby="wizard-username-msg"
                />
                {u.checking && <span className="caw-spin" aria-label="Checking" />}
                {u.valid === true && formData.username.length >= 3 && <b className="caw-yours"><Check16 />Yours</b>}
              </div>
            </label>
            <Msg id="wizard-username-msg" tone={u.valid === false ? 'error' : undefined}>{u.message}</Msg>
          </div>
          <div>
            <label className={`caw-field${e.valid === false ? ' is-bad' : ''}`}>
              <span>Email</span>
              <input
                id="wizard-email"
                type="email"
                placeholder="you@email.com"
                autoComplete="email"
                value={formData.email}
                onChange={(ev) => { updateForm('email', ev.target.value); validateEmail(ev.target.value); }}
                aria-invalid={e.valid === false}
                aria-describedby="wizard-email-msg"
              />
            </label>
            <Msg id="wizard-email-msg" tone="error">{e.message}</Msg>
          </div>
          <div>
            <label className={`caw-field${p.valid === false ? ' is-bad' : ''}`}>
              <span>Password</span>
              <div className="caw-field__row">
                <input
                  id="wizard-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={(ev) => { updateForm('password', ev.target.value); validatePassword(ev.target.value); }}
                  aria-describedby="wizard-password-msg"
                />
                <button
                  type="button"
                  className="caw-show"
                  onClick={(ev) => { ev.preventDefault(); setShowPassword((v) => !v); }}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            {formData.password && (
              <div className="caw-strength" id="wizard-password-msg">
                <span className={`caw-strength__bars is-${pwLevel}`} aria-hidden="true"><i /><i /><i /></span>
                <span className="caw-note">{p.message}</span>
              </div>
            )}
          </div>
        </div>

        <div className="caw-card caw-about">
          <div className="caw-card__title">About you</div>
          <fieldset className="caw-dob">
            <legend>Birthday</legend>
            <div className="caw-dob__row">
              <label className="caw-field">
                <span>Month</span>
                <select value={formData.dobMonth} autoComplete="bday-month" onChange={(ev) => setDob('dobMonth', ev.target.value)}>
                  <option value="">–</option>
                  {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m.slice(0, 3)}</option>)}
                </select>
              </label>
              <label className="caw-field">
                <span>Day</span>
                <input inputMode="numeric" maxLength={2} autoComplete="bday-day" value={formData.dobDay}
                  onChange={(ev) => setDob('dobDay', ev.target.value.replace(/\D/g, ''))} />
              </label>
              <label className="caw-field">
                <span>Year</span>
                <input inputMode="numeric" maxLength={4} autoComplete="bday-year" value={formData.dobYear}
                  onChange={(ev) => setDob('dobYear', ev.target.value.replace(/\D/g, ''))} />
              </label>
            </div>
          </fieldset>
          {dobMsg || <div className="caw-note caw-under">Confirms you’re 13 or older. Never shown on your profile.</div>}
          <label className="caw-field caw-gap">
            <span>Gender · optional</span>
            <select id="wizard-gender" value={formData.gender} onChange={(ev) => updateForm('gender', ev.target.value)}>
              <option value="">Prefer not to say</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="non-binary">Non-binary</option>
            </select>
          </label>
          <div className="caw-note caw-under">Only counted, anonymously, in artists’ listener stats.</div>
        </div>
      </>
    );
  };

  const renderLocation = () => (
    <>
      <Head title="Where’s" accent="home?" why="You vote and compete for your area. It’s set once and can’t change later, so choose where you actually live." />
      <div className="caw-find">
        <label className="caw-field">
          <span>Home address</span>
          <input
            id="wizard-address"
            type="text"
            placeholder="123 W 125th St, New York, NY"
            autoComplete="street-address"
            value={formData.address || ''}
            onChange={(e) => updateForm('address', e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); findArea(); } }}
          />
        </label>
        <button type="button" className="caw-find__btn" onClick={findArea} disabled={!formData.address || formData.detectingLocation}>
          {formData.detectingLocation ? <span className="caw-spin" aria-label="Finding" /> : 'Find'}
        </button>
      </div>
      <div className="caw-note caw-under caw-lockline"><Lock size={13} aria-hidden="true" />Only used to find your area. We don’t save it.</div>

      {formData.showWaitlistPrompt && (
        <div className="caw-outside" role="status">
          <div className="caw-outside__title">That address isn’t in Harlem.</div>
          <p className="caw-note">You can still use Unis as a visitor: listen, make playlists and vote in the Unis-wide race. Your city&rsquo;s own races start when it opens.</p>
          <button type="button" className="caw-btn" onClick={goToVisitorSignup}>Join from my city</button>
          <button type="button" className="caw-btn caw-btn--ghost" onClick={() => { updateForm('showWaitlistPrompt', false); setError(''); }}>
            I do live in Harlem. Try again
          </button>
        </div>
      )}

      {areaKey && (
        <div className="caw-map">
          <svg viewBox="0 0 346 150" role="img" aria-label={`Map of Harlem with ${formData.jurisdictionName} highlighted`}>
            <path d="M120 8 L232 14 L250 66 L104 70 Z" className={areaKey === 'uptown' ? 'is-on' : ''} />
            <path d="M104 74 L250 70 L262 132 L96 140 Z" className={areaKey === 'downtown' ? 'is-on' : ''} />
            <line x1="70" y1="72" x2="290" y2="68" className="caw-map__line" />
            <text x="292" y="72" className="caw-map__street">125th St</text>
            <text x="134" y="56" className={`caw-map__label${areaKey === 'uptown' ? ' is-on' : ''}`}>UPTOWN</text>
            <text x="128" y="112" className={`caw-map__label${areaKey === 'downtown' ? ' is-on' : ''}`}>DOWNTOWN</text>
            <circle cx="182" cy={areaKey === 'uptown' ? 34 : 98} r="12" className="caw-map__halo" />
            <circle cx="182" cy={areaKey === 'uptown' ? 34 : 98} r="5.5" className="caw-map__pin" />
          </svg>
          <div className="caw-map__found">
            <span className="caw-ok-dot" aria-hidden="true"><Check16 /></span>
            <div><div className="caw-note">Your area</div><div className="caw-map__name">{formData.jurisdictionName}</div></div>
          </div>
        </div>
      )}

      <div className="caw-sub" id="wizard-area-label">Or choose it yourself</div>
      <div className="caw-tiles" role="radiogroup" aria-labelledby="wizard-area-label">
        {[['uptown-harlem', 'Uptown Harlem', 'North of 125th St'], ['downtown-harlem', 'Downtown Harlem', 'South of 125th St']].map(([key, name, hint]) => {
          const on = formData.jurisdictionId === JURISDICTION_IDS[key];
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              className={`caw-tile${on ? ' is-on' : ''}`}
              onClick={() => { updateForm('jurisdictionId', JURISDICTION_IDS[key]); updateForm('jurisdictionName', name); }}
            >
              {name}<small>{hint}</small>
            </button>
          );
        })}
      </div>
    </>
  );

  const renderRole = () => (
    <>
      <Head title="Listen or" accent="create?" why="This decides the next couple of steps. Listeners can upgrade to an artist account later." />
      <div className="caw-roles" role="radiogroup" aria-label="How will you use Unis?">
        {[
          ['listener', 'Listener', <Headphones key="h" size={24} />, ['Discover Harlem’s music first', 'Vote every day for who wins', 'Earn from the people you invite']],
          ['artist', 'Artist', <Mic2 key="m" size={24} />, ['Upload your music', 'Compete for daily to yearly awards', 'Earn from sales and supporters']],
        ].map(([id, name, icon, points]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={formData.role === id}
            className={`caw-role${formData.role === id ? ' is-on' : ''}`}
            onClick={() => updateForm('role', id)}
          >
            <span className="caw-role__icon" aria-hidden="true">{icon}</span>
            <span className="caw-role__text">
              <b>{name}</b>
              <ul>{points.map((pt) => <li key={pt}>{pt}</li>)}</ul>
            </span>
          </button>
        ))}
      </div>

      <div className="caw-color">
        <div className="caw-color__head">
          <span id="wizard-theme-label" className="caw-card__title">Your color</span>
          <span className="caw-note">{THEME_OPTIONS.find((t) => t.id === theme)?.label}</span>
        </div>
        <div className="caw-swatches" role="radiogroup" aria-labelledby="wizard-theme-label">
          {THEME_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={theme === t.id}
              aria-label={t.label}
              className={`caw-swatch${theme === t.id ? ' is-on' : ''}`}
              style={{ '--sw': t.color }}
              onClick={() => updateForm('themePreference', t.id)}
            >
              {theme === t.id && <Check size={16} strokeWidth={3} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="caw-note caw-under">Unis is painted in it everywhere, starting now. Change it any time in Settings.</div>
      </div>
    </>
  );

  const renderListenerProfile = () => (
    <>
      <Head title="Put a" accent="face" after=" to it." why="Artists and neighbors see this when you vote, comment or message. Optional: you can add it later." />
      <div className="caw-me">
        <div className="caw-me__photo">
          {formData.listenerPhotoPreview
            ? <img src={formData.listenerPhotoPreview} alt="Your profile photo" />
            : <span className="caw-me__empty" aria-hidden="true"><Camera size={30} /></span>}
          <label className="caw-me__cam" title={formData.listenerPhotoPreview ? 'Change photo' : 'Add a photo'}>
            <input id="wizard-listener-photo" type="file" accept="image/*" onChange={handleListenerPhotoChange}
              aria-label={formData.listenerPhotoPreview ? 'Change photo' : 'Add a photo'} />
            <Camera size={17} aria-hidden="true" />
          </label>
        </div>
        <div className="caw-me__text">
          <div className="caw-me__name">@{formData.username || 'you'}</div>
          <span className="caw-chip">{formData.jurisdictionName || 'Harlem'} · Listener</span>
          <div className="caw-note caw-under">JPG, PNG or WebP, up to {FILE_LIMITS.photo.sizeLabel}</div>
          {formData.listenerPhotoPreview && (
            <button type="button" className="caw-link caw-link--sm" onClick={() => { updateForm('listenerPhotoFile', null); updateForm('listenerPhotoPreview', null); clearFileError('listenerPhoto'); }}>
              Remove photo
            </button>
          )}
        </div>
      </div>
      {fileError('listenerPhoto')}

      <label className="caw-area-label" htmlFor="wizard-listener-bio">
        Your bio · optional
      </label>
      <textarea
        id="wizard-listener-bio"
        className="caw-textarea"
        placeholder="A line or two about you and the music you love."
        value={formData.bio}
        onChange={(e) => updateForm('bio', e.target.value)}
        maxLength={500}
        rows={4}
        aria-describedby="wizard-bio-limit wizard-bio-hint"
      />
      <CharLimit id="wizard-bio-limit" length={formData.bio.length} max={500} />
      <div id="wizard-bio-hint" className="caw-note caw-under">
        Stuck? Start with one of these:
      </div>
      <div className="caw-starters">
        {BIO_STARTERS.map((s) => (
          <button key={s} type="button" className="caw-pill" onClick={() => updateForm('bio', (formData.bio ? `${formData.bio.trimEnd()} ${s}` : s).slice(0, 500))}>
            {s.trim()}
          </button>
        ))}
      </div>
    </>
  );

  const renderArtistProfile = () => (
    <>
      <Head title="Your artist" accent="profile." why="What listeners see on your page and next to every song you put up." />
      <div className={`caw-banner${formData.artistPhotoPreview ? ' has-photo' : ''}`}>
        {formData.artistPhotoPreview && <img src={formData.artistPhotoPreview} alt="Your artist photo" />}
        <div className="caw-banner__shade" />
        <div className="caw-banner__who">
          <div className="caw-label-sm">Artist · {formData.jurisdictionName || 'Harlem'}</div>
          <div className="caw-banner__name">{formData.displayName.trim() || formData.username || 'you'}</div>
        </div>
        <label className="caw-banner__btn">
          <input id="wizard-artist-photo" type="file" accept="image/*" onChange={handleArtistPhotoChange}
            aria-label={formData.artistPhotoPreview ? 'Change photo' : 'Add a photo'} />
          <Camera size={15} aria-hidden="true" />{formData.artistPhotoPreview ? 'Change photo' : 'Add photo'}
        </label>
      </div>
      {fileError('artistPhoto') || <div className="caw-note caw-under">A clear photo of you. JPG, PNG or WebP, up to {FILE_LIMITS.photo.sizeLabel}.</div>}

      <label className={`caw-field caw-gap${artistNameProblem(formData.displayName) ? ' is-bad' : ''}`}>
        <span>Artist name <span className="caw-note">Optional</span></span>
        <input
          id="wizard-artist-name"
          type="text"
          placeholder={formData.username || 'Your artist name'}
          value={formData.displayName}
          maxLength={ARTIST_NAME_MAX}
          onChange={(e) => updateForm('displayName', e.target.value)}
          aria-invalid={!!artistNameProblem(formData.displayName)}
          aria-describedby="wizard-artist-name-msg"
        />
      </label>
      <Msg id="wizard-artist-name-msg" tone={artistNameProblem(formData.displayName) ? 'error' : undefined}>
        {artistNameProblem(formData.displayName) || `How your name shows on Unis, spaces and all. Leave it blank to use @${formData.username || 'yourname'}.`}
      </Msg>

      <div className="caw-sub" id="wizard-genre-label">Your main genre</div>
      <div className="caw-note caw-sub-why">Decides which artist races you compete in.</div>
      <div className="caw-tiles caw-tiles--3" role="radiogroup" aria-labelledby="wizard-genre-label">
        {CANONICAL_GENRES.map((g) => {
          const on = formData.genreId === GENRE_IDS[g];
          return (
            <button key={g} type="button" role="radio" aria-checked={on} className={`caw-tile caw-tile--center${on ? ' is-on' : ''}`}
              onClick={() => updateForm('genreId', GENRE_IDS[g])}>
              {cap(g)}
            </button>
          );
        })}
      </div>

      <label className="caw-area-label" htmlFor="wizard-bio">
        Bio <span className="caw-note">Optional</span>
      </label>
      <textarea id="wizard-bio" className="caw-textarea caw-textarea--short" placeholder="Where you’re from, what you make, who you sound like…"
        value={formData.bio} onChange={(e) => updateForm('bio', e.target.value)} maxLength={500} rows={3}
        aria-describedby="wizard-artist-bio-limit" />
      <CharLimit id="wizard-artist-bio-limit" length={formData.bio.length} max={500} />
    </>
  );

  const renderSongUpload = () => (
    <>
      <Head title="Drop your" accent="debut." why="Your first song goes live with your account. Add more any time from your dashboard." />
      <div className="caw-preview" aria-label="Preview: how your song will look on Unis">
        <div className="caw-label-sm">Preview · how it’ll look on Unis</div>
        <div className="caw-preview__row">
          <span className="caw-preview__art">
            {formData.songArtworkPreview ? <img src={formData.songArtworkPreview} alt="" /> : <Music size={22} aria-hidden="true" />}
          </span>
          <span className="caw-preview__text">
            <b>{formData.songTitle.trim() || 'Your song title'}</b>
            <span>{formData.displayName.trim() || formData.username || 'you'}{genreName ? ` · ${cap(genreName)}` : ''}</span>
          </span>
          <span className="caw-preview__play" aria-hidden="true"><Play size={16} fill="currentColor" /></span>
        </div>
      </div>

      <label className="caw-field caw-gap">
        <span>Song title</span>
        <input id="wizard-song-title" type="text" placeholder="Track name" value={formData.songTitle}
          onChange={(e) => updateForm('songTitle', e.target.value)} />
      </label>

      <div className="caw-drops">
        <label className={`caw-drop${formData.songFile ? ' is-set' : ''}${fileErrors.songFile ? ' is-bad' : ''}`}>
          <input id="wizard-song-file" type="file" accept="audio/*" onChange={handleSongFileChange} aria-label="Audio file" />
          <Music size={24} aria-hidden="true" />
          {formData.songFile ? (
            <>
              <span className="caw-drop__name">{formData.songFileName}</span>
              <span className="caw-note">{formatFileSize(formData.songFile?.size || 0)} · Change</span>
            </>
          ) : (
            <><span>Add audio</span><span className="caw-note">MP3, WAV or FLAC</span></>
          )}
        </label>
        <label className={`caw-drop caw-drop--art${formData.songArtworkPreview ? ' is-set' : ''}${fileErrors.songArtwork ? ' is-bad' : ''}`}>
          <input id="wizard-song-artwork" type="file" accept="image/*" onChange={handleSongArtworkChange} aria-label="Cover art" />
          {formData.songArtworkPreview ? (
            <>
              <img src={formData.songArtworkPreview} alt="Cover art preview" />
              <span className="caw-drop__over">Cover art · Change</span>
            </>
          ) : (
            <><Camera size={24} aria-hidden="true" /><span>Add cover art</span><span className="caw-note">Square image</span></>
          )}
        </label>
      </div>
      {fileError('songFile')}
      {fileError('songArtwork')}
      <div className="caw-note caw-under">Audio up to {FILE_LIMITS.audio.sizeLabel}. Cover: square, at least 500 × 500.</div>

      <div className="caw-sdf">
        <SoundDiscoveryFields idPrefix="caw-sdf" genreId={formData.genreId} value={songDiscovery} onChange={setSongDiscovery} />
      </div>
      {formData.songTitle.trim() && !isDiscoveryComplete(songDiscovery) && (
        <div className="caw-note caw-under caw-sdf-missing">{discoveryProblem(songDiscovery)}</div>
      )}

      {showIsrc ? (
        <label className="caw-field caw-gap">
          <span>ISRC · optional</span>
          <input id="wizard-isrc" type="text" value={songIsrc} placeholder="e.g. USRC17607839" maxLength={15}
            onChange={(e) => setSongIsrc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        </label>
      ) : (
        <button type="button" className="caw-link" onClick={() => setShowIsrc(true)}>Add an ISRC code (optional)</button>
      )}

      <div className="caw-rights">
        <RightsConfirm
          idPrefix="caw-rights"
          checked={formData.songRightsConfirmed}
          onChange={(value) => { updateForm('songRightsConfirmed', value); if (value) setShowSongRightsAlert(false); }}
          showAlert={showSongRightsAlert}
        />
      </div>
    </>
  );

  const renderSupportArtist = () => {
    const nowArtist = artists.find((a) => a.userId === playingArtistId);
    const nowSong = nowArtist ? previewSongs[nowArtist.userId] : null;
    return (
      <>
        <Head title="Back an" accent="artist." why="Choose one artist to support. Tap a cover to hear their song first." />
        <div className="caw-card caw-how">
          <div className="caw-label-sm">How supporting works</div>
          <div className="caw-how__row"><span aria-hidden="true"><Coins size={14} /></span><span>Every month, <b>15% of your slice</b> of the Community Share goes to them.</span></div>
          <div className="caw-how__row"><span aria-hidden="true"><Heart size={14} /></span><span>It costs you nothing. <b>Your listening is the contribution.</b></span></div>
          <div className="caw-how__row"><span aria-hidden="true"><Repeat size={14} /></span><span>Switch any time. A change lands on the <b>1st of the month</b>.</span></div>
        </div>

        <div className="caw-filters">
          {[['all', 'All'], [JURISDICTION_IDS['uptown-harlem'], 'Uptown'], [JURISDICTION_IDS['downtown-harlem'], 'Downtown']].map(([id, label]) => (
            <button key={label} type="button" className={`caw-filter${artistFilter === id ? ' is-on' : ''}`}
              aria-pressed={artistFilter === id} onClick={() => setArtistFilter(id)}>
              {label}
            </button>
          ))}
          <label className="caw-search">
            <Search size={14} aria-hidden="true" />
            <input type="text" placeholder="Search artists" aria-label="Search artists" value={artistSearch}
              onChange={(e) => setArtistSearch(e.target.value)} />
          </label>
        </div>

        {artistsLoading ? (
          <div className="caw-empty"><span className="caw-spin" aria-hidden="true" /><p>Loading artists…</p></div>
        ) : filteredArtists.length === 0 ? (
          <div className="caw-empty"><p>No artists match that.</p></div>
        ) : (
          <ul className="caw-artists">
            {filteredArtists.map((artist) => {
              const sel = formData.supportedArtistId === artist.userId;
              const playing = playingArtistId === artist.userId && !previewPaused;
              const song = previewSongs[artist.userId];
              const cover = song?.artworkUrl || artist.photoUrl;
              const pick = () => { updateForm('supportedArtistId', artist.userId); updateForm('supportedArtistName', nameOf(artist)); };
              return (
                <li key={artist.userId} className={`caw-artist${sel ? ' is-on' : ''}${playingArtistId === artist.userId ? ' is-now' : ''}`}>
                  <button
                    type="button"
                    className="caw-artist__cover"
                    onClick={() => playArtistPreview(artist)}
                    disabled={!artist.defaultSongId}
                    aria-label={!artist.defaultSongId ? `${nameOf(artist)} has no song yet` : `${playing ? 'Pause' : 'Play'} ${nameOf(artist)}’s song`}
                  >
                    {cover ? <img src={buildUrl(cover)} alt="" /> : <span className="caw-artist__initial">{nameOf(artist)?.charAt(0).toUpperCase()}</span>}
                    {artist.defaultSongId && (
                      <span className="caw-artist__play" aria-hidden="true">
                        {playing ? <span className="caw-eq"><i /><i /><i /></span> : <Play size={12} fill="currentColor" />}
                      </span>
                    )}
                  </button>
                  <button type="button" className="caw-artist__pick" onClick={pick} aria-pressed={sel}
                    aria-label={`${sel ? 'Supporting' : 'Support'} ${nameOf(artist)}`}>
                    <span className="caw-artist__text">
                      <b>{nameOf(artist)}</b>
                      <span>
                        {song?.title ? `${song.title} · ` : ''}
                        {artist.jurisdiction?.name || 'Harlem'}
                        {!artist.defaultSongId ? ' · No song yet' : ''}
                      </span>
                    </span>
                    <span className="caw-artist__tick" aria-hidden="true">{sel && <Check size={14} strokeWidth={3.2} />}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <audio
          ref={audioRef}
          onTimeUpdate={handlePreviewTime}
          onEnded={handlePreviewEnded}
          onPause={() => setPreviewPaused(true)}
          onPlay={() => setPreviewPaused(false)}
        />

        {nowArtist && (
          <div className="caw-now" role="region" aria-label="Now previewing">
            <span className="caw-now__art">
              {(nowSong?.artworkUrl || nowArtist.photoUrl) && <img src={buildUrl(nowSong?.artworkUrl || nowArtist.photoUrl)} alt="" />}
            </span>
            <span className="caw-now__text">
              <span className="caw-label-sm">Now previewing</span>
              <b>{nowSong?.title ? `${nowSong.title} · ` : ''}{nameOf(nowArtist)}</b>
            </span>
            <button type="button" className="caw-now__pp" onClick={() => playArtistPreview(nowArtist)}
              aria-label={previewPaused ? 'Play preview' : 'Pause preview'}>
              {previewPaused ? <Play size={14} fill="currentColor" aria-hidden="true" /> : <Pause size={14} fill="currentColor" aria-hidden="true" />}
            </button>
            {formData.supportedArtistId !== nowArtist.userId && (
              <button type="button" className="caw-now__choose"
                onClick={() => { updateForm('supportedArtistId', nowArtist.userId); updateForm('supportedArtistName', nameOf(nowArtist)); }}>
                Choose
              </button>
            )}
            <span className="caw-now__bar" aria-hidden="true"><span style={{ width: `${audioProgress}%` }} /></span>
          </div>
        )}
      </>
    );
  };

  const renderReview = () => {
    const photo = isArtist ? formData.artistPhotoPreview : formData.listenerPhotoPreview;
    const d = isArtist ? describeDiscovery(songDiscovery, taxonomy) : null;
    const Row = ({ label, children, edit, editLabel }) => (
      <div className="caw-row">
        <span className="caw-row__label">{label}</span>
        <span className="caw-row__value">{children}</span>
        <button type="button" className="caw-row__edit" onClick={() => goToStep(edit)} aria-label={`Edit ${editLabel || label.toLowerCase()}`}>Edit</button>
      </div>
    );
    return (
      <>
        <Head title="Ready to" accent="join." why="This is how you’ll appear. Tap Edit to change anything." />
        <div className="caw-passport">
          <div className="caw-passport__top">
            <span className="caw-passport__photo">{photo ? <img src={photo} alt="" /> : (formData.username || '?').charAt(0).toUpperCase()}</span>
            <div>
              <div className="caw-passport__name">@{formData.username}</div>
              <div className="caw-note">{isArtist ? 'Artist' : 'Listener'} · {formData.jurisdictionName}</div>
            </div>
          </div>
          {formData.bio.trim() && <p className="caw-passport__bio">{formData.bio.trim()}</p>}
          <div className="caw-passport__support">
            <span className="caw-label-sm">Supporting</span>
            <b>{formData.supportedArtistName}</b>
          </div>
        </div>

        <div className="caw-rows">
          <Row label="Email" edit="basicInfo">{formData.email}</Row>
          <Row label="Birthday" edit="basicInfo">Private{age !== null && age < 18 ? ' · explicit songs hidden' : ''}</Row>
          <Row label="Color" edit="role"><i className="caw-row__dot" />{THEME_OPTIONS.find((t) => t.id === theme)?.label}</Row>
          {isArtist && <Row label="Debut" edit="songUpload" editLabel="debut track">{formData.songTitle} · {cap(genreName)}</Row>}
          {isArtist && d && <Row label="Sound" edit="songUpload" editLabel="sound and discovery">{[d.subgenres, d.moods, d.language].filter(Boolean).join(' · ')}</Row>}
        </div>

        <label className="caw-agree">
          <input type="checkbox" checked={formData.agreedToTerms} onChange={(e) => updateForm('agreedToTerms', e.target.checked)} />
          <span>
            I agree to the Terms of Service and <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.{' '}
            <a href="/terms" target="_blank" rel="noopener noreferrer">Read the Terms</a>
            <span className="caw-note"> 13+, one account per person, no hate speech or stolen music, and your area is permanent.</span>
          </span>
        </label>

        {isArtist && (
          <div className="caw-card caw-agreement">
            <div className="caw-card__title">Artist Upload Agreement</div>
            <ol>
              <li>You control every song you upload: no publisher or publishing administrator, no SESAC or GMR writer, no covers, no uncleared samples.</li>
              <li>You grant Unis a non-exclusive license to both the recording and the song itself.</li>
              <li>You’ll receive 60% of net revenue from audio ads on your songs (coming soon), as set out in the Terms.</li>
              <li>Terminable with 30 days notice.</li>
            </ol>
            <label className="caw-agree caw-agree--flat">
              <input type="checkbox" checked={formData.agreedToArtistTerms} onChange={(e) => updateForm('agreedToArtistTerms', e.target.checked)} />
              <span>I agree to the Artist Upload Agreement</span>
            </label>
          </div>
        )}
      </>
    );
  };

  const copyMyInvite = async () => {
    try {
      await navigator.clipboard.writeText(joinLink(myCode));
      feedback.success('Invite link copied');
    } catch {
      feedback.info(`Your code: ${myCode}`);
    }
  };

  const shareMyInvite = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on Unis',
          text: `Unis is invite-only. Here’s my invite: ${myCode}`,
          url: joinLink(myCode),
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    copyMyInvite();
  };

  const renderDone = () => (
    <div className="caw-done">
      <div className="caw-done__mark" role="img" aria-label="Email sent">
        <span className="caw-done__ring caw-done__ring--a" /><span className="caw-done__ring caw-done__ring--b" />
        <span className="caw-done__icon"><Mail size={56} strokeWidth={1.6} aria-hidden="true" /></span>
        <span className={`caw-done__badge${partialSuccess ? ' is-warn' : ''}`}>{partialSuccess ? <AlertCircle size={18} /> : <Check size={18} strokeWidth={3} />}</span>
      </div>
      <div className="caw-kicker">Account created</div>
      {partialSuccess ? (
        <>
          <h2 className="caw-title caw-title--center">You’re in. <em>One thing</em> to finish.</h2>
          {error && <p className="caw-why caw-center">{error}</p>}
        </>
      ) : (
        <>
          <h2 className="caw-title caw-title--center">Check your <em>email.</em></h2>
          <p className="caw-why caw-center">
            Welcome to Unis, @{formData.username}. One last tap and you’re in.
            {isArtist && (prelaunch ? ' Your debut track is attached and goes live when Unis opens.' : ' Your debut track is attached and goes live once you verify.')}
          </p>
        </>
      )}
      <div className="caw-chip caw-chip--lg">{verificationEmail}</div>
      <ol className="caw-next">
        <li><b>1</b>Open the email from Unis</li>
        <li><b>2</b>Tap the link to confirm it’s you</li>
        <li><b>3</b>{prelaunch ? 'We’ll email you the moment Unis opens' : partialSuccess ? 'Log in and add your track from your dashboard' : 'Come back and log in'}</li>
      </ol>
      <div className="caw-note caw-center">Nothing yet? Give it a minute and check your spam folder.</div>
      {myCode && (
        <div className="caw-card caw-mycode">
          <div className="caw-label-sm">Your invite code</div>
          <div className="caw-invite__value">{myCode}</div>
          <div className="caw-note">
            {prelaunch
              ? 'Unis is invite-only. Friends can join with your code now, before we open. It’s in your email too.'
              : 'Unis is invite-only. Friends join with your code. It’s in your email too.'}
          </div>
          <button type="button" className="caw-btn caw-btn--ghost" onClick={shareMyInvite}>Share my invite</button>
        </div>
      )}
    </div>
  );

  const renderStepContent = () => {
    switch (currentStepData?.id) {
      case 'welcome': return renderWelcome();
      case 'basicInfo': return renderBasicInfo();
      case 'location': return renderLocation();
      case 'role': return renderRole();
      case 'listenerProfile': return renderListenerProfile();
      case 'artistProfile': return renderArtistProfile();
      case 'songUpload': return renderSongUpload();
      case 'supportArtist': return renderSupportArtist();
      case 'review': return renderReview();
      default: return null;
    }
  };

  // The main button's words follow the step.
  const isLast = currentStep === totalSteps;
  let ctaLabel = 'Continue';
  if (currentStepData?.id === 'location') ctaLabel = 'This is home';
  else if (currentStepData?.id === 'role') ctaLabel = isArtist ? 'Continue as an artist' : formData.role ? 'Continue as a listener' : 'Continue';
  else if (currentStepData?.id === 'listenerProfile' && !formData.listenerPhotoFile && !formData.bio.trim()) ctaLabel = 'Skip for now';
  else if (currentStepData?.id === 'supportArtist') ctaLabel = formData.supportedArtistId ? `Support ${formData.supportedArtistName}` : 'Choose an artist to continue';
  else if (isLast) ctaLabel = loading ? (SUBMIT_PHASE_MESSAGES[submitPhase] || 'Creating…') : 'Create my account';

  // While creating: each phase with its state.
  const phases = [
    ...((isArtist ? formData.artistPhotoFile : formData.listenerPhotoFile) ? [['uploading-photo', 'Photo uploaded', 'Uploading your photo…']] : []),
    ['creating-account', 'Account created', 'Creating your account…'],
    ...(isArtist && formData.songFile ? [['uploading-song', 'Debut track uploaded', 'Uploading your debut track…']] : []),
  ];
  const phaseIndex = phases.findIndex(([key]) => key === submitPhase);

  // ============================================
  // Main render
  // ============================================

  return (
    <div className="caw-overlay">
      <div
        className={`caw${isWide ? ' is-wide' : ''}${done ? ' is-done' : ''}`}
        data-theme={theme}
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 id={titleId} className="caw-sr">
          {done ? 'Sign-up finished' : `Sign up for Unis, step ${currentStep} of ${totalSteps}: ${currentStepData?.title}`}
        </h2>
        <div className="caw-aura" aria-hidden="true" />

        {showHarlemCheck && (
          <HarlemCheckSheet
            areaName={formData.jurisdictionName || 'Harlem'}
            referrerName={formData.referrerUsername}
            referralCode={cleanReferral(formData.referralCode)}
            onConfirm={confirmHome}
            onChangeArea={() => setShowHarlemCheck(false)}
            onVisitor={goToVisitorSignup}
          />
        )}

        {isWide && (
          <aside className="caw-aside">
            <img className="caw-logo" src={logo} alt="Unis" />
            <div className="caw-aside__title">Join <em>Unis.</em></div>
            <p className="caw-why">
              {formData.referrerUsername && validation.referralCode.valid ? `Invited by @${formData.referrerUsername} · ` : ''}about 3 minutes
            </p>
            <nav aria-label="Sign-up steps">
              <ol className="caw-steps">
                {steps.map((st, i) => {
                  const state = done || i + 1 < currentStep ? 'done' : i + 1 === currentStep ? 'now' : '';
                  return (
                    <li key={st.id} className={`caw-steps__item${state ? ` is-${state}` : ''}`} aria-current={state === 'now' ? 'step' : undefined}>
                      <b>{state === 'done' ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : i + 1}</b>{st.title}
                    </li>
                  );
                })}
              </ol>
            </nav>
            <a className="caw-aside__help" href="/help" target="_blank" rel="noopener noreferrer">Questions? Visit the help center</a>
          </aside>
        )}

        <div className="caw-main">
          <div className="caw-top">
            {!isWide && currentStep > 1 && !done && !loading ? (
              <button type="button" className="caw-icon" onClick={goBack} aria-label="Back"><ChevronLeft size={20} /></button>
            ) : null}
            {!isWide && !done ? (
              <div
                className="caw-seg"
                role="progressbar"
                aria-valuenow={currentStep}
                aria-valuemin={1}
                aria-valuemax={totalSteps}
                aria-label={`Step ${currentStep} of ${totalSteps}: ${currentStepData?.title || ''}`}
              >
                {steps.map((st, i) => <i key={st.id} className={i + 1 <= currentStep ? 'is-on' : ''} />)}
              </div>
            ) : <span className="caw-top__fill" />}
            <button type="button" className="caw-icon" onClick={onClose} aria-label="Close sign-up"><X size={19} /></button>
          </div>

          <div className="caw-scroll" ref={contentRef}>
            <div className="caw-col">
              {error && !partialSuccess && !done && (
                <div className="caw-alert" role="alert">
                  <AlertCircle size={18} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
              <div className={`caw-step caw-step--${stepDirection}`} key={done ? 'done' : currentStep}>
                {done ? renderDone() : renderStepContent()}
              </div>
            </div>
          </div>

          <div className="caw-foot">
            <div className="caw-col">
              {loading && submitPhase && (
                <div className="caw-phases" role="status" aria-live="polite">
                  {phases.map(([key, doneLabel, nowLabel], i) => (
                    <div key={key} className={`caw-phase${i < phaseIndex ? ' is-done' : i === phaseIndex ? ' is-now' : ''}`}>
                      <span className="caw-phase__dot" aria-hidden="true">{i < phaseIndex && <Check size={12} strokeWidth={3} />}</span>
                      {i < phaseIndex ? doneLabel : nowLabel}
                    </div>
                  ))}
                  <div className="caw-note">Please keep this window open.</div>
                </div>
              )}
              {done ? (
                <button type="button" className="caw-cta" data-testid="caw-next"
                  onClick={prelaunch ? finishPrelaunch : () => { onClose(); navigate('/login'); }}>
                  {prelaunch ? 'Done' : 'Go to login'}
                </button>
              ) : (
                <div className="caw-foot__row">
                  {isWide && currentStep > 1 && !loading && (
                    <button type="button" className="caw-btn caw-btn--ghost caw-back" onClick={goBack}>Back</button>
                  )}
                  <button
                    type="button"
                    className={`caw-cta${loading ? ' is-loading' : ''}`}
                    data-testid="caw-next"
                    onClick={isLast ? handleSubmit : goNext}
                    disabled={!canProceed() || loading}
                  >
                    {ctaLabel}
                  </button>
                </div>
              )}
              {currentStep === 1 && !done && <div className="caw-note caw-center caw-under">About 3 minutes · {totalSteps} short steps</div>}
              {error && !loading && isLast && !done && (
                <div className="caw-alert caw-alert--sm"><AlertCircle size={16} aria-hidden="true" /><span>{error}</span></div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CreateAccountWizard;
