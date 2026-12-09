import { useCallback, useEffect, useState } from 'react';
import { Award, Flame, Medal, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

async function loadJson(courseId) {
  const response = await secureFetch(`/api/individual-learning/courses/${encodeURIComponent(courseId)}/leaderboard`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The course leaderboard could not be loaded.');
  return data;
}

export default function IndividualCourseLeaderboard({ courseId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const current = await loadJson(courseId);
      setData(current);
      setUpdatedAt(new Date());
      setError('');
    } catch (loadError) {
      setError(loadError.message || 'The course leaderboard could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    const interval = window.setInterval(() => { void refresh(); }, 20000);
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  return (
    <section className="individual-leaderboard" aria-labelledby="course-leaderboard-title">
      <header className="leaderboard-heading">
        <div><span className="individual-tag">LEARN TOGETHER</span><h2 id="course-leaderboard-title">Course leaderboard</h2><p>Points update as tasks are marked and lessons are completed.</p></div>
        <button type="button" className="individual-button secondary" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </header>
      {error && <p className="leaderboard-error" role="alert">{error}</p>}
      {data && (
        <>
          <div className="leaderboard-stats">
            <article><span><Flame size={17} /> Learning streak</span><strong>{data.learner.streakDays} days</strong><small>{data.learner.todayCompleted ? 'Lesson completed today' : 'Complete a lesson today to build your streak'}</small></article>
            <article><span><Award size={17} /> Your course XP</span><strong>{Number(data.learner.xp || 0).toLocaleString()} XP</strong><small>{Number(data.learner.weeklyXp || 0).toLocaleString()} XP this week</small></article>
            <article><span><Medal size={17} /> Your position</span><strong>#{data.learner.rank}</strong><small>Longest streak: {data.learner.longestStreak} days</small></article>
          </div>
          {data.previousWeekWinner && (
            <div className="leaderboard-winner">
              <span className="winner-sparkle sparkle-one"><Sparkles size={15} /></span><span className="winner-sparkle sparkle-two"><Sparkles size={13} /></span>
              <Trophy size={30} />
              <div><small>LAST WEEK'S COURSE CHAMPION</small><strong>{data.previousWeekWinner.name}</strong><span>{Number(data.previousWeekWinner.xp).toLocaleString()} XP · {data.previousWeekWinner.weekStart} – {data.previousWeekWinner.weekEnd}</span></div>
              <span className="winner-confetti" aria-hidden="true"><Sparkles size={20} /></span>
            </div>
          )}
          <div className="leaderboard-table-wrap">
            <table className="leaderboard-table">
              <thead><tr><th>Rank</th><th>Learner</th><th>Course XP</th><th>This week</th></tr></thead>
              <tbody>
                {data.leaderboard.map((learner) => (
                  <tr key={learner.learnerId} className={learner.isCurrentLearner ? 'current-learner' : ''}>
                    <td>{learner.rank <= 3 ? <span className={`leaderboard-medal rank-${learner.rank}`}><Medal size={17} /> #{learner.rank}</span> : `#${learner.rank}`}</td>
                    <td>{learner.name}{learner.isCurrentLearner && <span className="leaderboard-you">You</span>}</td>
                    <td><b>{Number(learner.xp || 0).toLocaleString()} XP</b></td>
                    <td>{Number(learner.weeklyXp || 0).toLocaleString()} XP</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {loading && !data && <p className="leaderboard-empty">Loading course standings…</p>}
            {!data.leaderboard.length && <p className="leaderboard-empty">Complete a lesson or task to earn the first course XP.</p>}
          </div>
          <p className="leaderboard-updated" aria-live="polite">
            Live standings refresh every 20 seconds{updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}.
          </p>
        </>
      )}
      {!data && loading && <p className="leaderboard-empty">Loading your learning streak and course standings…</p>}
    </section>
  );
}
