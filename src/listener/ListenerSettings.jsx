// src/listener/ListenerSettings.jsx
// Profile → Settings on the listener's own page (/profile#settings, where the
// side menu lands). The rows are the artist side's (artistProfile/SettingsSide).
import React, { useState } from 'react';
import { Eye, Mail, Music2, SquareCheckBig, Trophy } from 'lucide-react';
import { apiCall } from '../components/axiosInstance';
import { useFeedback, errorMessage } from '../context/FeedbackContext';
import { Switch } from '../ReleaseAlertSettings';
import { Account, Colour, Group, Ico, PlaybackRow, Tells, Words } from '../artistProfile/SettingsSide';

// What a person gets before they have ever changed anything (server defaults).
const DEFAULTS = { emailNotifications: true, publicProfile: true, showVoteHistory: false, showTopFour: true, showOnFanLists: true };

const ListenerSettings = ({ userId, settings, onSettings, onPassword, onDelete }) => {
  const feedback = useFeedback();
  const [saving, setSaving] = useState(null);
  const now = { ...DEFAULTS, ...settings };

  const row = (key, icon, title, text, said) => (
    <li>
      <Ico>{icon}</Ico><Words title={title} text={text} />
      <Switch
        on={Boolean(now[key])} label={title} disabled={saving === key}
        onChange={async (value) => {
          onSettings({ [key]: value });
          setSaving(key);
          try {
            await apiCall({ method: 'patch', url: `/v1/users/${userId}/preferences`, data: { [key]: value } });
            feedback.success(said[value ? 0 : 1], { id: `setting-${key}` });
          } catch (err) {
            console.error('[Listener] setting failed:', key, err);
            onSettings({ [key]: !value });
            feedback.error(errorMessage(err, 'That didn’t save. Try again.'));
          } finally {
            setSaving(null);
          }
        }}
      />
    </li>
  );

  return (
    <div className="af ap">
      <Colour userId={userId} />
      <div className="ap-cols">
        <div>
          <Group id="lx-see-h" title="What people can see">
            {row('publicProfile', <Eye size={20} />, 'Your photos', 'Off means only people you follow back.', ['Everyone can see your photos', 'Only people you follow back can see your photos'])}
            {row('showVoteHistory', <SquareCheckBig size={20} />, 'Your votes', 'On your profile.', ['Your votes are on your profile', 'Your votes are hidden'])}
            {row('showTopFour', <Music2 size={20} />, 'Your top four', 'On your profile.', ['Your top four is on your profile', 'Your top four is hidden'])}
            {row('showOnFanLists', <Trophy size={20} />, 'Your name on fan lists', 'First fans and Top fans. Never your play counts.', ['Your name can show on fan lists', 'Your name is off every fan list'])}
          </Group>
          <Account onPassword={onPassword} onDelete={onDelete} />
        </div>
        <div>
          <Tells>
            {row('emailNotifications', <Mail size={20} />, 'The Sunday email', now.emailNotifications ? 'Your area’s week, and yours.' : 'Off turns off new music emails too.', ['The Sunday email is on', 'Emails from Unis are off'])}
          </Tells>
          <Group id="lx-listen-h" title="Listening"><PlaybackRow /></Group>
        </div>
      </div>
    </div>
  );
};

export default ListenerSettings;
