import { isBookAudioEnabled, setBookAudioEnabled } from './bookAudio';

const ENCHANT_KEY = 'wex.enchantTableMode';

function readEnchantPref(): boolean {
  if (typeof localStorage === 'undefined') return true;
  const raw = localStorage.getItem(ENCHANT_KEY);
  return raw === null ? true : raw === 'true';
}

class BookPrefs {
  enchantMode = $state<boolean>(readEnchantPref());
  sounds = $state<boolean>(isBookAudioEnabled());

  setEnchantMode(v: boolean) {
    this.enchantMode = v;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ENCHANT_KEY, v ? 'true' : 'false');
    }
  }

  setSounds(v: boolean) {
    this.sounds = v;
    setBookAudioEnabled(v);
  }
}

export const bookPrefs = new BookPrefs();
