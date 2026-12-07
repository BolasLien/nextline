import type { Database } from '../core/database';
// /api/* 路由。路徑與參數清單見 docs/api.md；驗證方式見 docs/auth.md。
import { authorizeToken, type TokenRouteEnv } from './auth';
import { errorResponse, parseId, toHttpError } from './http';
import {
  addBlocker,
  createComment,
  createIssue,
  getComment,
  getIssue,
  listBlockers,
  listComments,
  listEvents,
  listIssues,
  listRecentComments,
  removeBlocker,
  revertEvent,
  updateComment,
  updateIssue,
} from './issues';
import { DEFAULT_OWNER_NAME, type Writer, agentWriter, ownerName } from './owner';
import { createProject, getProject, listProjects, mergeProject, updateProject } from './projects';
import { createSprint, getSprint, listSprints, updateSprint } from './sprints';
import { getStats } from './stats';

export interface ApiEnv extends TokenRouteEnv {
  // 「人」的名字（./owner.ts，NX-244）
  OWNER_NAME?: string;
}

type Handler = () => Promise<Response>;
type Routes = Partial<Record<string, Handler>>;

export async function handleApi(request: Request, env: ApiEnv, url: URL): Promise<Response> {
  const rejection = await authorizeToken(request, env);
  if (rejection) return rejection;
  return routeApi(request, env.DB, url, agentWriter(ownerName(env)));
}

// 驗證過後的路由，/api（token）與 /app-api（瀏覽器的 Access JWT，見 ./browser.ts）共用同一套。
// 路徑的第一段（api 或 app-api）在 match 裡略過，所以兩邊的子路徑完全相同。
// writer 是誰在寫（./owner.ts）：/api 是 agent（token），/app-api 是 owner（網頁登入的人，author／actor 由伺服器設定，NX-233）。
// writer.owner 是「人」的名字：待驗收的票只有他寫 comment 會交回 Todo（NX-287），GET /owner 回給前端。
export async function routeApi(
  request: Request,
  db: Database,
  url: URL,
  writer: Writer = agentWriter(DEFAULT_OWNER_NAME),
): Promise<Response> {
  try {
    const routes = match(request, db, url, writer);
    if (routes === null) return errorResponse(404, '找不到這個 API 路徑');
    const handler = routes[request.method];
    if (handler === undefined) {
      return new Response(JSON.stringify({ error: '不支援這個方法' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json', Allow: Object.keys(routes).join(', ') },
      });
    }
    return await handler();
  } catch (e) {
    const err = toHttpError(e);
    if (err !== null) return errorResponse(err.status, err.message, err.extra);
    throw e;
  }
}

function match(
  request: Request,
  db: Database,
  url: URL,
  writer: Writer,
): Routes | null {
  const { owner } = writer;
  const parts = url.pathname
    .replace(/\/+$/, '')
    .split('/')
    .slice(2)
    .map(safeDecode);
  if (parts.includes(null)) return null;
  const [resource, id, sub, subId, action] = parts as string[];

  switch (resource) {
    case 'issues':
      if (id === undefined) {
        return { GET: () => listIssues(db, url), POST: () => createIssue(db, request) };
      }
      if (sub === undefined) {
        return { GET: () => getIssue(db, id), PATCH: () => updateIssue(db, id, request, writer) };
      }
      if (parts.length === 3 && sub === 'comments') {
        return { GET: () => listComments(db, id), POST: () => createComment(db, id, request, writer) };
      }
      if (parts.length === 3 && sub === 'events') {
        return { GET: () => listEvents(db, id) };
      }
      if (parts.length === 5 && sub === 'events' && subId !== undefined && action === 'revert') {
        return { POST: () => revertEvent(db, id, parseId(subId, '變更紀錄'), request, writer) };
      }
      if (sub === 'blockers') {
        if (parts.length === 3) return { GET: () => listBlockers(db, id), POST: () => addBlocker(db, id, request, writer) };
        if (parts.length === 4 && subId !== undefined) {
          return { DELETE: () => removeBlocker(db, id, subId, url.searchParams.get('actor') ?? undefined, writer) };
        }
      }
      return null;
    case 'owner':
      if (id !== undefined) return null;
      return { GET: () => Promise.resolve(Response.json({ name: owner })) };
    case 'comments':
      if (id === undefined) return { GET: () => listRecentComments(db, url) };
      if (parts.length !== 2) return null;
      return {
        GET: () => getComment(db, parseId(id, ' comment')),
        PATCH: () => updateComment(db, parseId(id, ' comment'), request),
      };
    case 'projects':
      if (id === undefined) return { GET: () => listProjects(db), POST: () => createProject(db, request) };
      if (parts.length === 2) {
        return {
          GET: async () => Response.json(await getProject(db, parseId(id, ' Project'))),
          PATCH: () => updateProject(db, parseId(id, ' Project'), request),
        };
      }
      if (parts.length === 3 && sub === 'merge') {
        return { POST: () => mergeProject(db, parseId(id, ' Project'), request) };
      }
      return null;
    case 'sprints':
      if (id === undefined) return { GET: () => listSprints(db), POST: () => createSprint(db, request) };
      if (parts.length !== 2) return null;
      return {
        GET: async () => Response.json(await getSprint(db, parseId(id, ' Sprint'))),
        PATCH: () => updateSprint(db, parseId(id, ' Sprint'), request),
      };
    case 'stats':
      if (id !== undefined) return null;
      return { GET: () => getStats(db, url, owner) };
    default:
      return null;
  }
}

function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
