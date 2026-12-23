/* ==========================================================================
   家庭學習總控台 (study-hub) — 單一真實來源設定檔
   Zero-Build Vanilla JS UMD/IIFE — 支援瀏覽器與 Node.js 測試
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.StudyHubConfig = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FIREBASE_DB_URL =
    'https://math-review-6-default-rtdb.asia-southeast1.firebasedatabase.app';
  const ASSET_VERSION = '20261223_1';
  const EXCLUDED_REPOS = ['Tiger_5th-2-nd', 'pixel-game'];

  const GRADE_GROUPS = [
    { id: 'g6', label: '六年級', icon: '6️⃣', shortLabel: '六年級' },
    { id: 'g5', label: '五年級', icon: '5️⃣', shortLabel: '五年級' },
    { id: 'g2', label: '二年級', icon: '2️⃣', shortLabel: '二年級' },
    { id: 'g1', label: '一年級', icon: '1️⃣', shortLabel: '一年級' },
    { id: 'exam', label: '英文檢定', icon: '🌍', shortLabel: '檢定' }
  ];

  const SITES = [
    {
      id: 'g6_chinese',
      grade: 'g6',
      name: '六上國語',
      shortName: '六國',
      icon: '📖',
      url: 'https://ddd8836203.github.io/chinese_review/',
      repo: 'chinese_review',
      accent: '#5b4bdb',
      note: '南一版',
      streams: [
        {
          id: 'g6_chinese',
          label: '國語',
          shortLabel: '六國',
          logsNode: 'g6_chinese_logs',
          usersNode: 'g6_chinese_users',
          color: '#5b4bdb'
        }
      ]
    },
    {
      id: 'g6_math',
      grade: 'g6',
      name: '六上數學',
      shortName: '六數',
      icon: '➗',
      url: 'https://ddd8836203.github.io/math_review_6/',
      repo: 'math_review_6',
      accent: '#4f46e5',
      note: '翰林版',
      streams: [
        {
          id: 'g6_math',
          label: '數學',
          shortLabel: '六數',
          logsNode: 'g6_math_logs',
          usersNode: 'g6_math_users',
          color: '#4f46e5'
        }
      ]
    },
    {
      id: 'g6_scisoc',
      grade: 'g6',
      name: '六上自然＆社會',
      shortName: '六自社',
      icon: '🔬',
      url: 'https://ddd8836203.github.io/science_review_6/',
      repo: 'science_review_6',
      accent: '#059669',
      note: '康軒版・同站雙科',
      streams: [
        {
          id: 'g6_science',
          label: '自然',
          shortLabel: '六自',
          logsNode: 'g6_science_logs',
          usersNode: 'g6_science_users',
          color: '#059669'
        },
        {
          id: 'g6_social',
          label: '社會',
          shortLabel: '六社',
          logsNode: 'g6_social_logs',
          usersNode: 'g6_social_users',
          color: '#0284c7'
        }
      ]
    },
    {
      id: 'g6_english',
      grade: 'g6',
      name: '六上英語',
      shortName: '六英',
      icon: '🇬🇧',
      url: 'https://ddd8836203.github.io/tiger_english_6_v2/',
      repo: 'tiger_english_6_v2',
      accent: '#7c3aed',
      note: 'School + Extra',
      streams: [
        {
          id: 'g6_english',
          label: '英語',
          shortLabel: '六英',
          logsNode: 'g6_english_logs',
          usersNode: 'g6_english_users',
          color: '#7c3aed'
        }
      ]
    },
    {
      id: 'g6_spelling',
      grade: 'g6',
      name: 'Spelling Bee 6',
      shortName: '六拼',
      icon: '🐝',
      url: 'https://ddd8836203.github.io/tiger_spelling_bee_6/',
      repo: 'tiger_spelling_bee_6',
      accent: '#0ea5e9',
      note: '單字拼寫特訓',
      streams: [
        {
          id: 'g6_spelling',
          label: 'Spelling 6',
          shortLabel: '六拼',
          logsNode: 'g6_spelling_logs',
          usersNode: 'g6_spelling_users',
          color: '#0ea5e9'
        }
      ]
    },
    {
      id: 'g5_chinese',
      grade: 'g5',
      name: '五上國語',
      shortName: '五國',
      icon: '📕',
      url: 'https://ddd8836203.github.io/chinese_review_5/',
      repo: 'chinese_review_5',
      accent: '#6366f1',
      note: '翰林版',
      streams: [
        {
          id: 'g5_chinese',
          label: '國語',
          shortLabel: '五國',
          logsNode: 'g5_chinese_logs',
          usersNode: 'g5_chinese_users',
          color: '#6366f1'
        }
      ]
    },
    {
      id: 'g5_math',
      grade: 'g5',
      name: '五上數學',
      shortName: '五數',
      icon: '📐',
      url: 'https://ddd8836203.github.io/ddd8836203-math_review_5/',
      repo: 'ddd8836203-math_review_5',
      accent: '#4338ca',
      note: '康軒版',
      streams: [
        {
          id: 'g5_math',
          label: '數學',
          shortLabel: '五數',
          logsNode: 'g5_math_logs',
          usersNode: 'g5_math_users',
          color: '#4338ca'
        }
      ]
    },
    {
      id: 'g5_scisoc',
      grade: 'g5',
      name: '五上自然＆社會',
      shortName: '五自社',
      icon: '🧪',
      url: 'https://ddd8836203.github.io/science_review_5/',
      repo: 'science_review_5',
      accent: '#10b981',
      note: '康軒版・同站雙科',
      streams: [
        {
          id: 'g5_science',
          label: '自然',
          shortLabel: '五自',
          logsNode: 'g5_science_logs',
          usersNode: 'g5_science_users',
          color: '#10b981'
        },
        {
          id: 'g5_social',
          label: '社會',
          shortLabel: '五社',
          logsNode: 'g5_social_logs',
          usersNode: 'g5_social_users',
          color: '#0284c7'
        }
      ]
    },
    {
      id: 'g2_chinese',
      grade: 'g2',
      name: '二上國語',
      shortName: '二國',
      icon: '🦁',
      url: 'https://ddd8836203.github.io/chinese_review_2/',
      repo: 'chinese_review_2',
      accent: '#b45309',
      note: '南一版・含注音',
      streams: [
        {
          id: 'g2_chinese',
          label: '國語',
          shortLabel: '二國',
          logsNode: 'g2_chinese_logs',
          usersNode: 'g2_chinese_users',
          color: '#b45309'
        }
      ]
    },
    {
      id: 'g2_math',
      grade: 'g2',
      name: '二上數學',
      shortName: '二數',
      icon: '🔢',
      url: 'https://ddd8836203.github.io/math_review_2/',
      repo: 'math_review_2',
      accent: '#d97706',
      note: '翰林版・含注音',
      streams: [
        {
          id: 'g2_math',
          label: '數學',
          shortLabel: '二數',
          logsNode: 'g2_math_logs',
          usersNode: 'g2_math_users',
          color: '#d97706'
        }
      ]
    },
    {
      id: 'g1_chinese',
      grade: 'g1',
      name: '一上國語',
      shortName: '一國',
      icon: '✏️',
      url: 'https://ddd8836203.github.io/chinese_review_1/',
      repo: 'chinese_review_1',
      accent: '#e11d48',
      note: '翰林版・含筆順',
      streams: [
        {
          id: 'g1_chinese',
          label: '國語',
          shortLabel: '一國',
          logsNode: 'g1_chinese_logs',
          usersNode: 'g1_chinese_users',
          color: '#e11d48'
        }
      ]
    },
    {
      id: 'g1_math',
      grade: 'g1',
      name: '一上數學',
      shortName: '一數',
      icon: '🧮',
      url: 'https://ddd8836203.github.io/math_review_1/',
      repo: 'math_review_1',
      accent: '#f43f5e',
      note: '康軒版・含鐘面',
      streams: [
        {
          id: 'g1_math',
          label: '數學',
          shortLabel: '一數',
          logsNode: 'g1_math_logs',
          usersNode: 'g1_math_users',
          color: '#f43f5e'
        }
      ]
    },
    {
      id: 'g1_spelling',
      grade: 'g1',
      name: '一年級 Spelling Bee',
      shortName: '一拼',
      icon: '🔤',
      url: 'https://ddd8836203.github.io/spelling_bee/',
      repo: 'spelling_bee',
      accent: '#0d9488',
      note: '自然發音與拼讀',
      streams: [
        {
          id: 'g1_spelling',
          label: 'Spelling 1',
          shortLabel: '一拼',
          logsNode: 'g1_spelling_logs',
          usersNode: 'g1_spelling_users',
          color: '#0d9488'
        }
      ]
    },
    {
      id: 'ket',
      grade: 'exam',
      name: '劍橋英檢 KET',
      shortName: 'KET',
      icon: '🏝️',
      url: 'https://ddd8836203.github.io/cambridge-ket-island/',
      repo: 'cambridge-ket-island',
      accent: '#059669',
      note: 'Cambridge A2 KET',
      streams: [
        {
          id: 'ket',
          label: 'KET',
          shortLabel: 'KET',
          logsNode: 'ket_prep_v1_logs',
          usersNode: 'ket_prep_v1_users',
          color: '#059669'
        }
      ]
    }
  ];

  const STREAMS = SITES.reduce((acc, site) => {
    for (const s of site.streams) {
      acc.push(
        Object.assign({}, s, {
          siteId: site.id,
          siteName: site.name,
          siteUrl: site.url,
          siteIcon: site.icon,
          grade: site.grade
        })
      );
    }
    return acc;
  }, []);

  const KID_PROFILES = [
    {
      id: 'rex',
      name: 'Rex',
      icon: '🦊',
      grade: 'g6',
      gradeLabel: '六年級',
      group: 'primary',
      color: '#4f46e5',
      aliases: ['rex']
    },
    {
      id: 'hugo',
      name: 'Hugo',
      icon: '🐻',
      grade: 'g5',
      gradeLabel: '五年級',
      group: 'primary',
      color: '#059669',
      aliases: ['hugo']
    },
    {
      id: 'ian',
      name: 'Ian',
      icon: '🦁',
      grade: 'g2',
      gradeLabel: '二年級',
      group: 'primary',
      color: '#b45309',
      aliases: ['lan', 'ian', 'hugo_bro']
    },
    {
      id: 'lucas',
      name: 'Lucas',
      icon: '🚀',
      grade: 'g1',
      gradeLabel: '一年級',
      group: 'primary',
      color: '#e11d48',
      aliases: ['lucas']
    },
    {
      id: 'enoch',
      name: 'Enoch',
      icon: '🌟',
      grade: 'g2',
      gradeLabel: '其他',
      group: 'other',
      color: '#3d5494',
      aliases: ['enoch']
    },
    {
      id: 'henry',
      name: 'Henry',
      icon: '🦖',
      grade: 'g2',
      gradeLabel: '其他',
      group: 'other',
      color: '#3a735b',
      aliases: ['henry']
    },
    {
      id: 'margaret',
      name: 'Margaret',
      icon: '🦄',
      grade: 'g2',
      gradeLabel: '其他',
      group: 'other',
      color: '#7d4e8a',
      aliases: ['margaret']
    },
    {
      id: 'ben',
      name: 'Ben',
      icon: '🐯',
      grade: 'g2',
      gradeLabel: '其他',
      group: 'other',
      color: '#2c6e85',
      aliases: ['ben']
    },
    {
      id: 'doo',
      name: 'Doo',
      icon: '🐼',
      grade: 'g2',
      gradeLabel: '其他',
      group: 'other',
      color: '#64748b',
      aliases: ['doo']
    }
  ];

  const ACCESS_GROUPS = {
    hm72k: {
      id: 'hm72k',
      title: '五・二年級學習儀表板',
      allLabel: '全部 7 位',
      kidIds: ['hugo', 'ian', 'enoch', 'henry', 'margaret', 'ben', 'doo'],
      grades: ['g5', 'g2', 'exam']
    }
  };

  const TEST_UID_PATTERN = /^(test\d*|verify.*|demo.*)$/i;

  const ALIAS_MAP = {};
  for (const profile of KID_PROFILES) {
    ALIAS_MAP[profile.id.toLowerCase()] = profile;
    for (const alias of profile.aliases) {
      ALIAS_MAP[alias.toLowerCase()] = profile;
    }
  }

  return {
    FIREBASE_DB_URL,
    ASSET_VERSION,
    EXCLUDED_REPOS,
    GRADE_GROUPS,
    SITES,
    STREAMS,
    KID_PROFILES,
    ACCESS_GROUPS,
    TEST_UID_PATTERN,
    ALIAS_MAP
  };
});
