"""python3 -m unittest discover tier2/scripts"""
import importlib.machinery
import importlib.util
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
loader = importlib.machinery.SourceFileLoader('web_worktree', str(Path(__file__).with_name('web-worktree')))
w = importlib.util.module_from_spec(importlib.util.spec_from_loader('web_worktree', loader))
loader.exec_module(w)
w.getpass.getuser = lambda: 'me'


def env(text):
    return w.rewrite_env(text, 'dummy', '/tmp/d.sqlite')


class RewriteEnv(unittest.TestCase):
    def check(self, before, after):
        self.assertEqual(env(before)[0], after)

    def test_a_local_url_keeps_its_login_and_options(self):
        self.check('DATABASE_URL="postgresql://u:p@localhost:5433/shop?schema=public" # main', 'DATABASE_URL="postgresql://u:p@localhost:5433/dummy?schema=public" # main')
        self.check('DATABASE_URL=mysql://root@127.0.0.1/shop', 'DATABASE_URL=mysql://root@127.0.0.1/dummy')
        self.check('DATABASE_URL=postgres://localhost', 'DATABASE_URL=postgres://localhost/dummy')

    def test_a_hosted_database_is_never_kept(self):
        for url in ['postgres://u:secret@db.example.com/prod?sslmode=require', 'postgresql+asyncpg://u:secret@10.0.0.4:5432/prod', 'mysql://u:secret@aws.connect.psdb.cloud/prod',
                    'mongodb+srv://u:secret@cluster0.example.net/prod', 'libsql://prod.turso.io?authToken=secret', 'postgres://u:secret@${PROD_HOST}/prod',
                    'jdbc:postgresql://db.example.com/prod', 'postgres://u:p@ss/word@db.example.com/prod', 'postgres://u:a#secret@db.example.com/prod']:
            text = env(f'ANY_NAME={url}')[0]
            for part in ['secret', 'prod', 'PROD', 'example', 'psdb', '10.0.0.4']:
                self.assertNotIn(part, text, url)
        text, found, _ = env('DB_HOST=db.example.com\nDB_PORT=6543\nDB_USER=admin\nDB_PASSWORD=secret\nDB_NAME=prod')
        self.assertEqual(text, 'DB_HOST=127.0.0.1\nDB_PORT=5432\nDB_USER=me\nDB_PASSWORD=\nDB_NAME=dummy')
        self.assertEqual(found[0]['host'], '127.0.0.1')

    def test_sqlite_keeps_the_form_of_its_url(self):
        self.check('A=file:./dev.db?mode=rwc', 'A=file:/tmp/d.sqlite?mode=rwc')
        self.check('A=sqlite:data/app.db', 'A=sqlite:/tmp/d.sqlite')
        self.check('A=sqlite:///app.db', 'A=sqlite:////tmp/d.sqlite')
        self.check('DB_CONNECTION=sqlite\nDB_DATABASE=/x/app.sqlite', 'DB_CONNECTION=sqlite\nDB_DATABASE=/tmp/d.sqlite')

    def test_separate_variables(self):
        self.check('PGHOST=localhost\nPGUSER=u\nPGDATABASE=shop', 'PGHOST=localhost\nPGUSER=u\nPGDATABASE=dummy')
        self.assertEqual(env('MYSQL_DATABASE=shop')[1][0]['driver'], 'mysql')

    def test_everything_else_is_left_alone(self):
        text = 'APP_NAME=Shop\nAPP_PORT=3000\nDB_QUEUE_TABLE=jobs\nREDIS_URL=redis://cache:6379\nNEXT_PUBLIC_URL=https://shop.test\n# DATABASE_URL=postgres://x/y\n'
        self.assertEqual(env(text), (text, [], []))
        self.assertEqual(env('NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co')[2], ['NEXT_PUBLIC_SUPABASE_URL'])

    def test_names_fit_postgres(self):
        self.assertEqual(w.db_name('Shop', 'feat/card-search'), 'shop_feat_card_search')
        self.assertLessEqual(len(w.db_name('Shop', 'feat/' + 'x' * 90) + '_test'), 63)


if __name__ == '__main__':
    unittest.main()
