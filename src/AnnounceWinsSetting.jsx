// src/AnnounceWinsSetting.jsx — Artist dashboard → Settings → Announce my wins.
//
// On (the default): when the artist or one of their songs wins an award, Unis
// can post it on its Instagram and TikTok (the backend's social drafts job,
// and Admin → Announcements). Off: Unis doesn't post their wins. Their award
// page and winner email still happen, so they can share it themselves.
//
// Saves through PATCH /v1/users/{userId}/preferences { announceWins }, the
// same endpoint as the other account switches.
import React, { useEffect, useState } from 'react';
import { apiCall } from './components/axiosInstance';
import { useFeedback, errorMessage } from './context/FeedbackContext';
import { Switch } from './ReleaseAlertSettings';
import './releaseAlerts.scss';

const AnnounceWinsSetting = ({ userId, initial = true, headingLevel = 'h3' }) => {
  const feedback = useFeedback();
  const [on, setOn] = useState(initial !== false);
  const [saving, setSaving] = useState(false);
  const H = headingLevel;

  useEffect(() => { setOn(initial !== false); }, [initial]);

  const save = async (value) => {
    if (!userId) return;
    const before = on;
    setOn(value);
    setSaving(true);
    try {
      await apiCall({ method: 'patch', url: `/v1/users/${userId}/preferences`, data: { announceWins: value } });
      feedback.success(value ? 'Unis can announce your wins' : 'Unis won’t announce your wins');
    } catch (err) {
      console.error('[AnnounceWins] save failed:', err?.message);
      setOn(before);
      feedback.error(errorMessage(err, 'Couldn’t save that. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="ad-panel ra-settings" aria-labelledby="aw-settings-title">
      <div className="ad-panel__head">
        <H id="aw-settings-title">
          Announce <em>my wins</em>
        </H>
      </div>
      <div className="ra-setting">
        <div>
          <strong>Post my awards on Unis&rsquo;s socials</strong>
          <span>
            When you or your songs win, Unis can share it on its Instagram and TikTok. Turn this off and it
            won&rsquo;t. You still get your award page to share yourself.
          </span>
        </div>
        <Switch
          on={on}
          label="Announce my wins on Unis's social accounts"
          disabled={saving}
          onChange={save}
        />
      </div>
    </section>
  );
};

export default AnnounceWinsSetting;
