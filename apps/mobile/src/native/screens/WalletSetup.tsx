import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { t } from "../../i18n";
import { confirmBackup, passphraseError, setupWallet } from "../../walletLock.ts";
import { Button, Card, Notice, ui } from "../ui.tsx";

type Backup = { phrase: string[]; confirmWords: number[] };

// The node shows the phrase to a paired device once. It is held here, outside
// the screen, so changing tabs or the app lock does not lose it before the
// words are confirmed.
let pending: Backup | null = null;

export const backupPending = () => pending !== null;

/** First-run wallet lock for a node with no screen of its own: passphrase, then the backup words. */
export function WalletSetup({ minChars, onChange }: { minChars: number; onChange: () => void }) {
  const [backup, setBackup] = useState(pending);
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const keep = (next: Backup | null) => {
    pending = next;
    setBackup(next);
    setDone(next === null);
    onChange();
  };
  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(passphraseError(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  if (backup) {
    // The node asks for three of the words back. With none to check, writing them down is the end.
    const confirm = (words: string[]) =>
      run(async () => {
        if (words.length) await confirmBackup(words);
        keep(null);
      }, t("walletLock.wordsCheckFailed"));
    return <BackupWords backup={backup} busy={busy} message={message} onConfirm={words => void confirm(words)} />;
  }

  // The screen drops this card once the node's new lock state has synced.
  if (done) return <Notice text={t("native.walletSetup.done")} />;

  const short = passphrase.length < minChars;
  const create = () =>
    run(async () => {
      const created = await setupWallet(passphrase);
      setPassphrase("");
      setRepeat("");
      keep({ phrase: created.phrase, confirmWords: created.confirmWords });
    }, t("walletLock.setPassphraseFailed"));
  return (
    <Card title={t("native.walletSetup.protectTitle")}>
      <Text style={ui.muted}>{t("native.walletSetup.protectBody")}</Text>
      <TextInput style={ui.input} value={passphrase} onChangeText={setPassphrase} secureTextEntry autoCapitalize="none" placeholder={t("walletLock.passphraseLabel")} accessibilityLabel={t("walletLock.passphraseLabel")} />
      <TextInput style={ui.input} value={repeat} onChangeText={setRepeat} secureTextEntry autoCapitalize="none" placeholder={t("walletLock.repeatPassphrase")} accessibilityLabel={t("walletLock.repeatPassphrase")} />
      {passphrase && short ? <Text style={ui.muted}>{t("walletLock.minChars", { count: minChars })}</Text> : null}
      {repeat && passphrase !== repeat ? <Text style={ui.muted}>{t("walletLock.mismatch")}</Text> : null}
      {message ? <Notice tone="error" text={message} /> : null}
      <Button label={t("walletLock.setPassphrase")} busy={busy} disabled={short || passphrase !== repeat} onPress={() => void create()} />
    </Card>
  );
}

function BackupWords({ backup, busy, message, onConfirm }: { backup: Backup; busy: boolean; message: string | null; onConfirm: (words: string[]) => void }) {
  const [written, setWritten] = useState(false);
  const [words, setWords] = useState(() => backup.confirmWords.map(() => ""));
  if (!written) {
    return (
      <Card title={t("native.walletSetup.backupTitle")}>
        <Text style={ui.muted}>{t("native.walletSetup.backupBody", { count: backup.phrase.length })}</Text>
        <View style={{ gap: 6 }}>
          {backup.phrase.map((word, index) => (
            <Text key={index} style={ui.subtitle} selectable>
              {index + 1}. {word}
            </Text>
          ))}
        </View>
        <Button label={t("walletLock.wroteItDown")} onPress={() => (backup.confirmWords.length ? setWritten(true) : onConfirm([]))} />
      </Card>
    );
  }
  return (
    <Card title={t("native.walletSetup.confirmTitle")}>
      {backup.confirmWords.map((position, index) => (
        <TextInput
          key={position}
          style={ui.input}
          value={words[index]}
          onChangeText={text => setWords(all => all.map((word, i) => (i === index ? text : word)))}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t("walletLock.word", { number: position })}
          accessibilityLabel={t("walletLock.word", { number: position })}
        />
      ))}
      {message ? <Notice tone="error" text={message} /> : null}
      <Button label={t("walletLock.confirmBackupAction")} busy={busy} disabled={words.some(word => !word.trim())} onPress={() => onConfirm(words.map(word => word.trim()))} />
      <Button label={t("walletLock.showWordsAgain")} kind="plain" onPress={() => setWritten(false)} />
    </Card>
  );
}
