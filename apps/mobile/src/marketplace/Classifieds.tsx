import { useCallback, useEffect, useState } from "react";
import { formatNumber } from "../format";
import { t } from "../i18n";
import { placeDisplayName } from "../countries";
import {
  contactClassified,
  createClassified,
  deleteClassified,
  fetchClassifieds,
  fetchPublicClassifieds,
  fetchContactThreads,
  replyContact,
  type Classified,
  type ClassifiedCategory,
  type ClassifiedDraft,
  type ClassifiedKind,
  type ContactThread,
} from "../classifieds";
import { useNodeResource } from "../useNodeResource";
import { Empty } from "./Marketplace";
import { PageHeading } from "./PageHeading";
import { useLockedAction } from "./SellerKit";
import { Dialog } from "./WalletLock";

const CATEGORIES: ClassifiedCategory[] = ["goods", "services", "housing", "jobs", "other"];
const PAGE_SIZES = [25, 50] as const;

function categoryLabel(name: ClassifiedCategory): string {
  return t(`classifieds.category.${name}`);
}

function kindLabel(kind: ClassifiedKind): string {
  return t(kind === "wtb" ? "classifieds.kind.wtb" : "classifieds.kind.wts");
}

type Tab = "listings" | "inbox";

/** Browse, post, and contact on the node's WTB / WTS board. */
export function Classifieds({ guest = false }: { guest?: boolean } = {}) {
  const [tab, setTab] = useState<Tab>("listings");
  const [kind, setKind] = useState<ClassifiedKind | "">("");
  const [category, setCategory] = useState<ClassifiedCategory | "">("");
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [listPage, setListPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(25);
  const [compose, setCompose] = useState(false);
  const [selected, setSelected] = useState<Classified | null>(null);
  const [thread, setThread] = useState<ContactThread | null>(null);
  const fetcher = guest ? fetchPublicClassifieds : fetchClassifieds;
  const loadBoard = useCallback(
    () =>
      fetcher({
        kind: kind || undefined,
        category: category || undefined,
        q: query.trim() || undefined,
        region: region.trim() || undefined,
        limit: pageSize,
        offset: listPage * pageSize,
      }),
    [kind, category, query, region, pageSize, listPage, fetcher],
  );
  const board = useNodeResource(loadBoard, 15000, true);
  const inbox = useNodeResource(fetchContactThreads, 15000, !guest);
  const threads = inbox.data ?? [];
  const posts = board.data?.classifieds ?? [];
  const total = board.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(listPage, pages - 1);
  const start = total === 0 ? 0 : page * pageSize;

  useEffect(() => {
    void board.refresh();
  }, [loadBoard, board.refresh]);

  function resetPage() {
    setListPage(0);
  }

  function changePage(next: number) {
    setListPage(Math.max(0, Math.min(next, pages - 1)));
  }

  function pagination(bottom = false) {
    return (
      <nav className="ob-order-pagination" aria-label={t(bottom ? "classifieds.paginationBottom" : "classifieds.pagination")}>
        <button type="button" aria-label={t("common.firstPage")} disabled={page === 0} onClick={() => changePage(0)}>«</button>
        <button type="button" disabled={page === 0} onClick={() => changePage(page - 1)}>{t("common.previous")}</button>
        <span>{t("common.pageOf", { page: page + 1, pages: formatNumber(pages) })}</span>
        <button type="button" disabled={page + 1 >= pages} onClick={() => changePage(page + 1)}>{t("common.next")}</button>
        <button type="button" aria-label={t("common.lastPage")} disabled={page + 1 >= pages} onClick={() => changePage(pages - 1)}>»</button>
      </nav>
    );
  }

  return (
    <section className="ob-classifieds">
      <PageHeading
        title={t("classifieds.title")}
        description={t(guest ? "classifieds.descriptionGuest" : "classifieds.description")}
        action={guest ? undefined : <button type="button" className="ob-primary" onClick={() => setCompose(true)}>{t("classifieds.newPost")}</button>}
      />

      <nav className="ob-classifieds-tabs" aria-label={t("classifieds.viewsAria")}>
        <button type="button" aria-current={tab === "listings" ? "page" : undefined} onClick={() => setTab("listings")}>{t("classifieds.tabListings")}</button>
        {!guest && <button type="button" aria-current={tab === "inbox" ? "page" : undefined} onClick={() => setTab("inbox")}>
          {t("classifieds.tabInbox")}
          {threads.length > 0 ? <span className="ob-classifieds-tab-count">{threads.length}</span> : null}
        </button>}
      </nav>

      {tab === "listings" ? (
        <>
          <div className="ob-classifieds-filters" role="search">
            <div className="ob-classifieds-segment" role="group" aria-label={t("classifieds.kindAria")}>
              {([["", "classifieds.all", "classifieds.allKinds"], ["wtb", "classifieds.kindShort.wtb", "classifieds.kind.wtb"], ["wts", "classifieds.kindShort.wts", "classifieds.kind.wts"]] as const).map(([value, label, title]) => (
                <button
                  key={value || "all"}
                  type="button"
                  title={t(title)}
                  aria-pressed={kind === value}
                  onClick={() => { setKind(value); resetPage(); }}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            <label className="ob-classifieds-filter">
              <span className="ob-sr-only">{t("classifieds.category")}</span>
              <select
                value={category}
                onChange={event => { setCategory(event.target.value as ClassifiedCategory | ""); resetPage(); }}
                aria-label={t("classifieds.category")}
              >
                <option value="">{t("classifieds.allCategories")}</option>
                {CATEGORIES.map(name => (
                  <option key={name} value={name}>{categoryLabel(name)}</option>
                ))}
              </select>
            </label>
            <label className="ob-classifieds-filter ob-classifieds-filter-grow">
              <span className="ob-sr-only">{t("classifieds.searchAria")}</span>
              <input
                value={query}
                onChange={event => { setQuery(event.target.value); resetPage(); }}
                placeholder={t("classifieds.searchPlaceholder")}
                aria-label={t("classifieds.searchAria")}
              />
            </label>
            <label className="ob-classifieds-filter">
              <span className="ob-sr-only">{t("classifieds.region")}</span>
              <input
                value={region}
                onChange={event => { setRegion(event.target.value); resetPage(); }}
                placeholder={t("classifieds.regionPlaceholder")}
                aria-label={t("classifieds.region")}
              />
            </label>
            <label className="ob-classifieds-filter">
              <span className="ob-sr-only">{t("common.perPage")}</span>
              <select
                aria-label={t("classifieds.perPageAria")}
                value={pageSize}
                onChange={event => { setPageSize(Number(event.target.value)); resetPage(); }}
              >
                {PAGE_SIZES.map(size => <option key={size} value={size}>{t("classifieds.perPageOption", { size })}</option>)}
              </select>
            </label>
          </div>

          {board.error && <p className="ob-form-error" role="alert">{board.error}</p>}
          {board.loading && !board.data ? <p role="status">{t("classifieds.loading")}</p> : null}

          {!board.loading && total === 0 ? (
            <Empty
              icon="paper"
              title={t("classifieds.emptyTitle")}
              text={kind || category || query.trim() || region.trim() ? t("classifieds.emptyFiltered") : guest ? t("classifieds.emptyGuest") : t("classifieds.emptyText")}
            >
              {!guest && <button type="button" className="ob-primary" onClick={() => setCompose(true)}>{t("classifieds.newPost")}</button>}
            </Empty>
          ) : total > 0 ? (
            <>
              <div className="ob-order-list-meta">
                <p role="status" aria-live="polite">
                  {t("classifieds.range", { start: formatNumber(start + 1), end: formatNumber(Math.min(start + pageSize, total)), count: total })}
                </p>
                {total > pageSize ? pagination() : null}
              </div>
              <ul className="ob-classifieds-list">
                {posts.map(post => (
                  <li key={post.id}>
                    <button type="button" className="ob-classifieds-card" onClick={() => { setSelected(post); setThread(null); }}>
                      <div className="ob-classifieds-card-meta">
                        <span className={`ob-classifieds-kind is-${post.kind}`}>{kindLabel(post.kind)}</span>
                        <span>{categoryLabel(post.category)}</span>
                        {post.region ? <span>{placeDisplayName(post.region)}</span> : null}
                        <span>{t("classifieds.daysLeft", { count: post.lifeDays })}</span>
                      </div>
                      <strong>{post.title}</strong>
                      <p>{post.body}</p>
                    </button>
                  </li>
                ))}
              </ul>
              {total > pageSize ? <div className="ob-order-pagination-footer">{pagination(true)}</div> : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          {inbox.error && <p className="ob-form-error" role="alert">{inbox.error}</p>}
          {inbox.loading && !inbox.data ? <p role="status">{t("classifieds.loadingThreads")}</p> : null}
          {!inbox.loading && threads.length === 0 ? (
            <Empty icon="paper" title={t("classifieds.noThreadsTitle")} text={t("classifieds.noThreadsText")} />
          ) : (
            <ul className="ob-classifieds-list">
              {threads.map(item => (
                <li key={item.id}>
                  <button type="button" className="ob-classifieds-card" onClick={() => setThread(item)}>
                    <div className="ob-classifieds-card-meta">
                      <span>{item.asPoster ? t("classifieds.incoming") : t("classifieds.sent")}</span>
                      <span>{t("classifieds.messages", { count: item.messages.length })}</span>
                    </div>
                    <strong>{item.title || t("classifieds.contactFallback")}</strong>
                    <p>{item.messages.at(-1)?.text ?? t("classifieds.noMessages")}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {compose ? (
        <ComposeDialog
          onClose={() => setCompose(false)}
          onPosted={() => {
            setCompose(false);
            setTab("listings");
            resetPage();
            void board.refresh();
          }}
        />
      ) : null}

      {selected && !thread ? (
        <PostDetail
          post={selected}
          guest={guest}
          onClose={() => setSelected(null)}
          onContacted={next => {
            setThread(next);
            setSelected(null);
            setTab("inbox");
            void inbox.refresh();
          }}
          onDeleted={() => {
            setSelected(null);
            void board.refresh();
          }}
        />
      ) : null}

      {thread ? (
        <ThreadView
          thread={thread}
          onClose={() => setThread(null)}
          onUpdated={next => {
            setThread(next);
            void inbox.refresh();
          }}
        />
      ) : null}
    </section>
  );
}

function ComposeDialog({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const [draft, setDraft] = useState<ClassifiedDraft>({ kind: "wtb", category: "goods", title: "", body: "", lifeDays: 14 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { run, dialog } = useLockedAction(setError);

  return (
    <Dialog label={t("classifieds.composeTitle")} className="ob-classifieds-dialog" onCancel={busy ? () => undefined : onClose}>
      <form
        className="ob-classifieds-compose"
        onSubmit={event => {
          event.preventDefault();
          setError("");
          setBusy(true);
          void run(async () => {
            try {
              await createClassified(draft);
              onPosted();
            } finally {
              setBusy(false);
            }
          });
        }}
      >
        <header>
          <h2>{t("classifieds.composeTitle")}</h2>
          <p>{t("classifieds.composeHint")}</p>
        </header>

        <div className="ob-classifieds-compose-row">
          <div className="ob-field">
            <span>{t("classifieds.fieldKind")}</span>
            <div className="ob-classifieds-segment" role="group" aria-label={t("classifieds.kindAria")}>
              <button type="button" aria-pressed={draft.kind === "wtb"} onClick={() => setDraft({ ...draft, kind: "wtb" })}>{t("classifieds.kind.wtb")}</button>
              <button type="button" aria-pressed={draft.kind === "wts"} onClick={() => setDraft({ ...draft, kind: "wts" })}>{t("classifieds.kind.wts")}</button>
            </div>
          </div>
          <label className="ob-field">
            <span>{t("classifieds.fieldCategory")}</span>
            <select value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value as ClassifiedCategory })}>
              {CATEGORIES.map(name => <option key={name} value={name}>{categoryLabel(name)}</option>)}
            </select>
          </label>
        </div>

        <label className="ob-field">
          <span>{t("classifieds.fieldTitle")}</span>
          <input
            value={draft.title}
            maxLength={120}
            placeholder={t("classifieds.titlePlaceholder")}
            data-dialog-autofocus
            onChange={event => setDraft({ ...draft, title: event.target.value })}
          />
        </label>

        <label className="ob-field">
          <span>{t("classifieds.fieldBody")}</span>
          <textarea
            value={draft.body}
            maxLength={4000}
            rows={5}
            placeholder={t("classifieds.bodyPlaceholder")}
            onChange={event => setDraft({ ...draft, body: event.target.value })}
          />
        </label>

        <div className="ob-classifieds-compose-row">
          <label className="ob-field">
            <span>{t("classifieds.regionOptional")}</span>
            <input value={draft.region ?? ""} placeholder={t("classifieds.regionExamplePlaceholder")} onChange={event => setDraft({ ...draft, region: event.target.value })} />
          </label>
          <label className="ob-field">
            <span>{t("classifieds.daysLive")}</span>
            <div className="ob-classifieds-days">
              <input
                inputMode="numeric"
                value={String(draft.lifeDays ?? 14)}
                onChange={event => setDraft({ ...draft, lifeDays: Number(event.target.value) || 0 })}
              />
              <span>{t("classifieds.daysUnit")}</span>
            </div>
          </label>
        </div>

        {error && <p className="ob-form-error" role="alert">{error}</p>}
        <div className="ob-form-actions">
          <button type="button" className="ob-secondary" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button type="submit" className="ob-primary" disabled={busy}>{t("classifieds.post")}</button>
        </div>
      </form>
      {dialog}
    </Dialog>
  );
}

function PostDetail({
  post,
  guest = false,
  onClose,
  onContacted,
  onDeleted,
}: {
  post: Classified;
  guest?: boolean;
  onClose: () => void;
  onContacted: (thread: ContactThread) => void;
  onDeleted: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { run, dialog } = useLockedAction(setError);

  return (
    <Dialog label={post.title} className="ob-classifieds-dialog" onCancel={busy ? () => undefined : onClose}>
      <article className="ob-classifieds-detail">
        <header>
          <div className="ob-classifieds-card-meta">
            <span className={`ob-classifieds-kind is-${post.kind}`}>{kindLabel(post.kind)}</span>
            <span>{categoryLabel(post.category)}</span>
            {post.region ? <span>{placeDisplayName(post.region)}</span> : null}
            <span>{t("classifieds.daysLeft", { count: post.lifeDays })}</span>
          </div>
          <h2>{post.title}</h2>
          <p>{post.body}</p>
        </header>
        {guest ? (
          <div className="ob-form-actions">
            <button type="button" className="ob-secondary" onClick={onClose}>{t("common.close")}</button>
          </div>
        ) : (
          <form
            onSubmit={event => {
              event.preventDefault();
              setError("");
              setBusy(true);
              void run(async () => {
                try {
                  onContacted(await contactClassified(post.id, text));
                  setText("");
                } finally {
                  setBusy(false);
                }
              });
            }}
          >
            <label className="ob-field">
              <span>{t("classifieds.contactLabel")}</span>
              <textarea
                value={text}
                maxLength={2000}
                rows={3}
                placeholder={t("classifieds.contactPlaceholder")}
                data-dialog-autofocus
                onChange={event => setText(event.target.value)}
              />
            </label>
            {error && <p className="ob-form-error" role="alert">{error}</p>}
            <div className="ob-form-actions">
              <button
                type="button"
                className="ob-secondary"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setBusy(true);
                  void run(async () => {
                    try {
                      await deleteClassified(post.id);
                      onDeleted();
                    } finally {
                      setBusy(false);
                    }
                  });
                }}
              >
                {t("common.delete")}
              </button>
              <button type="button" className="ob-secondary" disabled={busy} onClick={onClose}>{t("common.close")}</button>
              <button type="submit" className="ob-primary" disabled={busy}>{t("common.send")}</button>
            </div>
          </form>
        )}
        {dialog}
      </article>
    </Dialog>
  );
}

function when(at: number): string {
  if (!at) return "";
  return new Date(at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function ThreadView({
  thread,
  onClose,
  onUpdated,
}: {
  thread: ContactThread;
  onClose: () => void;
  onUpdated: (thread: ContactThread) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { run, dialog } = useLockedAction(setError);

  return (
    <Dialog label={thread.title || t("classifieds.contactFallback")} className="ob-classifieds-dialog" onCancel={busy ? () => undefined : onClose}>
      <article className="ob-classifieds-detail">
        <header>
          <div className="ob-classifieds-card-meta">
            <span>{thread.asPoster ? t("classifieds.incoming") : t("classifieds.sent")}</span>
          </div>
          <h2>{thread.title || t("classifieds.contactFallback")}</h2>
        </header>
        <div className="ob-classifieds-messages">
          {thread.messages.map((message, index) => {
            const isMe = message.from === "me";
            const prev = index > 0 ? thread.messages[index - 1] : undefined;
            const isFirstInRun = !prev || prev.from !== message.from;
            const classes = [
              isMe ? "is-me" : "is-them",
              isFirstInRun ? "is-first-in-group" : "is-consecutive",
            ].join(" ");

            return (
              <p key={message.id} className={classes}>
                {isMe ? (
                  isFirstInRun && <strong className="ob-sr-only">{t("classifieds.you")}</strong>
                ) : (
                  isFirstInRun && <strong>{t("classifieds.them")}</strong>
                )}
                <span>{message.text}</span>
                {message.at > 0 && <span className="ob-message-time">{when(message.at)}</span>}
              </p>
            );
          })}
        </div>
        <form
          onSubmit={event => {
            event.preventDefault();
            setError("");
            setBusy(true);
            void run(async () => {
              try {
                onUpdated(await replyContact(thread.id, text));
                setText("");
              } finally {
                setBusy(false);
              }
            });
          }}
        >
          <label className="ob-field">
            <span>{t("classifieds.reply")}</span>
            <textarea
              value={text}
              maxLength={2000}
              rows={2}
              placeholder={t("classifieds.replyPlaceholder")}
              data-dialog-autofocus
              onChange={event => setText(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (text.trim() && !busy) {
                    (event.currentTarget.form as HTMLFormElement | null)?.requestSubmit();
                  }
                }
              }}
            />
          </label>
          {error && <p className="ob-form-error" role="alert">{error}</p>}
          <div className="ob-form-actions">
            <span className="ob-message-hint">{t("classifieds.enterHint")}</span>
            <button type="button" className="ob-secondary" disabled={busy} onClick={onClose}>{t("common.close")}</button>
            <button type="submit" className="ob-primary" disabled={busy || !text.trim()}>
              {busy ? t("classifieds.sending") : t("common.send")}
            </button>
          </div>
        </form>
        {dialog}
      </article>
    </Dialog>
  );
}
