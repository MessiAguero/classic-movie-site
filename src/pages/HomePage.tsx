import MovieView from '../components/MovieView';
import { formatDate, getTodayMovie, isStoreLoaded, todayStr, useMovies } from '../lib/store';
import { Link } from 'react-router-dom';

export default function HomePage() {
  useMovies(); // 订阅数据更新（云端加载完成时自动刷新）
  if (!isStoreLoaded()) {
    return <div style={{ padding: '100px 20px', textAlign: 'center', color: 'var(--ink-dim)' }}>正在加载今日电影…</div>;
  }
  const movie = getTodayMovie();
  if (!movie) return <div style={{ padding: '100px 20px', textAlign: 'center' }}>暂无已发布电影</div>;
  const isToday = movie.date === todayStr();

  return (
    <div>
      <div className="daynav">
        <span className="datechip">
          {isToday ? '今日推荐' : '最近推荐'} · {formatDate(movie.date)}
        </span>
        <Link to="/history" className="btn-ghost">
          历史推荐
        </Link>
      </div>
      <MovieView movie={movie} />
    </div>
  );
}
