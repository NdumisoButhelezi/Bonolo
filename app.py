from flask import Flask, render_template, request, jsonify, session, redirect, url_for, flash, g
from werkzeug.security import generate_password_hash, check_password_hash
import os
import sqlite3
import logging
import time
from collections import defaultdict
from functools import wraps
from dotenv import load_dotenv
from datetime import datetime, timezone, timedelta

load_dotenv()

app = Flask(__name__, static_folder='static', template_folder='templates')
app.secret_key = os.getenv('SECRET_KEY', 'dev_secret_key')

# ── Session security ──────────────────────────────────────────────────────────
app.config['SESSION_COOKIE_HTTPONLY']  = True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(hours=8)

# ── Brute-force protection (in-memory) ───────────────────────────────────────
_login_attempts: dict = defaultdict(list)   # key: username → [epoch, ...]
_MAX_ATTEMPTS   = 5
_LOCKOUT_SECS   = 300   # 5 minutes

def _is_locked(username: str) -> bool:
    now = time.time()
    _login_attempts[username] = [
        t for t in _login_attempts[username] if now - t < _LOCKOUT_SECS
    ]
    return len(_login_attempts[username]) >= _MAX_ATTEMPTS

def _record_fail(username: str):
    _login_attempts[username].append(time.time())

def _clear_attempts(username: str):
    _login_attempts.pop(username, None)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(levelname)s %(message)s'
)
logger = logging.getLogger(__name__)

DB_PATH = os.path.join(os.path.dirname(__file__), 'bonolo.db')

# ── Database helpers ──────────────────────────────────────────────────────────

def get_db():
    """Return a per-request SQLite connection (stored on Flask's g object)."""
    if 'db' not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close_db(exc=None):
    db = g.pop('db', None)
    if db is not None:
        db.close()

def init_db():
    """Create all tables if they don't exist yet."""
    with sqlite3.connect(DB_PATH) as db:
        # Students / users
        db.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id             INTEGER  PRIMARY KEY AUTOINCREMENT,
                username       TEXT     NOT NULL UNIQUE,
                password       TEXT     NOT NULL,
                role           TEXT     NOT NULL DEFAULT 'student',
                full_name      TEXT,
                student_number TEXT,
                email          TEXT,
                consent_given  INTEGER  DEFAULT NULL,
                consent_date   DATETIME DEFAULT NULL,
                created        DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # POPIA audit trail — every consent change is recorded
        db.execute('''
            CREATE TABLE IF NOT EXISTS consent_logs (
                id         INTEGER  PRIMARY KEY AUTOINCREMENT,
                user_id    INTEGER  NOT NULL REFERENCES users(id),
                action     TEXT     NOT NULL,  -- 'granted' | 'revoked'
                ip_address TEXT,
                logged_at  DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Counselling requests — available with OR without consent
        db.execute('''
            CREATE TABLE IF NOT EXISTS counselling_requests (
                id             INTEGER  PRIMARY KEY AUTOINCREMENT,
                user_id        INTEGER  NOT NULL REFERENCES users(id),
                reason         TEXT     NOT NULL,
                message        TEXT,
                urgency        TEXT     NOT NULL DEFAULT 'normal',
                status         TEXT     NOT NULL DEFAULT 'pending',
                submitted_at   DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Mood entries (consent_given=1 required)
        db.execute('''
            CREATE TABLE IF NOT EXISTS mood_entries (
                id         INTEGER  PRIMARY KEY AUTOINCREMENT,
                user_id    INTEGER  NOT NULL REFERENCES users(id),
                score      INTEGER  NOT NULL CHECK(score BETWEEN 1 AND 10),
                note       TEXT,
                logged_at  DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Structured mental-health surveys
        db.execute('''
            CREATE TABLE IF NOT EXISTS survey_responses (
                id           INTEGER  PRIMARY KEY AUTOINCREMENT,
                user_id      INTEGER  NOT NULL REFERENCES users(id),
                survey_type  TEXT     NOT NULL,  -- 'stress'|'anxiety'|'sleep'|'academic'
                answers      TEXT     NOT NULL,  -- JSON blob
                score        INTEGER  NOT NULL,
                submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        # Counsellor availability profiles
        db.execute('''
            CREATE TABLE IF NOT EXISTS counsellor_profiles (
                id              INTEGER  PRIMARY KEY AUTOINCREMENT,
                user_id         INTEGER  NOT NULL UNIQUE REFERENCES users(id),
                bio             TEXT,
                specialisation  TEXT,
                session_types   TEXT     NOT NULL DEFAULT 'online,in_person',
                available       INTEGER  NOT NULL DEFAULT 1
            )
        ''')
        # Appointment slots defined by counsellors / admin
        db.execute('''
            CREATE TABLE IF NOT EXISTS appointment_slots (
                id             INTEGER  PRIMARY KEY AUTOINCREMENT,
                counsellor_id  INTEGER  NOT NULL REFERENCES users(id),
                slot_start     DATETIME NOT NULL,
                slot_end       DATETIME NOT NULL,
                session_type   TEXT     NOT NULL DEFAULT 'online',
                booked         INTEGER  NOT NULL DEFAULT 0
            )
        ''')
        # Booked appointments
        db.execute('''
            CREATE TABLE IF NOT EXISTS appointments (
                id             INTEGER  PRIMARY KEY AUTOINCREMENT,
                student_id     INTEGER  NOT NULL REFERENCES users(id),
                slot_id        INTEGER  NOT NULL UNIQUE REFERENCES appointment_slots(id),
                counsellor_id  INTEGER  NOT NULL REFERENCES users(id),
                session_type   TEXT     NOT NULL DEFAULT 'online',
                is_emergency   INTEGER  NOT NULL DEFAULT 0,
                status         TEXT     NOT NULL DEFAULT 'confirmed',
                notes          TEXT,
                booked_at      DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        db.commit()

def seed_defaults():
    """Insert default admin and counsellor accounts if they don't exist."""
    from werkzeug.security import generate_password_hash
    defaults = [
        {
            'username':       'admin',
            'password':       generate_password_hash('Admin@1234'),
            'role':           'admin',
            'full_name':      'System Administrator',
            'student_number': None,
            'email':          'admin@bonolo.ac.za',
        },
        {
            'username':       'counsellor',
            'password':       generate_password_hash('Counsel@1234'),
            'role':           'counsellor',
            'full_name':      'Campus Counsellor',
            'student_number': None,
            'email':          'counsellor@bonolo.ac.za',
        },
    ]
    with sqlite3.connect(DB_PATH) as db:
        for u in defaults:
            existing = db.execute(
                'SELECT id FROM users WHERE username = ?', (u['username'],)
            ).fetchone()
            if not existing:
                db.execute(
                    '''INSERT INTO users (username, password, role, full_name, student_number, email)
                       VALUES (:username, :password, :role, :full_name, :student_number, :email)''',
                    u
                )
        db.commit()

        # Seed counsellor profile
        c_row = db.execute("SELECT id FROM users WHERE username='counsellor'").fetchone()
        if c_row:
            cid = c_row[0]
            exists = db.execute(
                'SELECT id FROM counsellor_profiles WHERE user_id=?', (cid,)
            ).fetchone()
            if not exists:
                db.execute(
                    '''INSERT INTO counsellor_profiles (user_id, bio, specialisation, session_types)
                       VALUES (?, ?, ?, ?)''',
                    (cid,
                     'Registered counsellor with 8 years of student wellness experience.',
                     'Stress, anxiety, academic pressure, grief',
                     'online,in_person')
                )

            # Seed 3 available slots for the next 3 days if none exist
            slot_count = db.execute(
                'SELECT COUNT(*) FROM appointment_slots WHERE counsellor_id=?', (cid,)
            ).fetchone()[0]
            if slot_count == 0:
                from datetime import date, timedelta as td
                today = date.today()
                for delta in range(1, 4):
                    day = today + td(days=delta)
                    for hour in (9, 11, 14):
                        start = f"{day} {hour:02d}:00:00"
                        end   = f"{day} {hour:02d}:50:00"
                        db.execute(
                            '''INSERT INTO appointment_slots
                               (counsellor_id, slot_start, slot_end, session_type)
                               VALUES (?, ?, ?, ?)''',
                            (cid, start, end, 'online')
                        )
                        db.execute(
                            '''INSERT INTO appointment_slots
                               (counsellor_id, slot_start, slot_end, session_type)
                               VALUES (?, ?, ?, ?)''',
                            (cid, start, end, 'in_person')
                        )
        db.commit()

def find_user(username_or_email):
    """Look up a user by username or email (case-insensitive)."""
    row = get_db().execute(
        'SELECT * FROM users WHERE username = ? OR lower(email) = lower(?)',
        (username_or_email, username_or_email)
    ).fetchone()
    return dict(row) if row else None

def find_user_by_id(user_id):
    row = get_db().execute(
        'SELECT * FROM users WHERE id = ?', (user_id,)
    ).fetchone()
    return dict(row) if row else None

# Initialise DB on first import / startup
with app.app_context():
    init_db()
    seed_defaults()

def login_required(f):
    @wraps(f)
    def wrapped(*args, **kwargs):
        if 'user' not in session:
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return wrapped

def role_required(*roles):
    """Decorator: allow access if the logged-in user's role is in `roles`."""
    def decorator(f):
        @wraps(f)
        def wrapped(*args, **kwargs):
            if 'user' not in session:
                return redirect(url_for('login'))
            if session['user'].get('role') not in roles:
                logger.warning("Forbidden: user %s tried to access %s role area",
                               session['user'].get('username'), roles)
                return render_template('403.html'), 403
            return f(*args, **kwargs)
        return wrapped
    return decorator

# ── Page routes ───────────────────────────────────────────────────────────────

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/register')
def register():
    if 'user' in session:
        return redirect(url_for('dashboard'))
    return render_template('register.html')

@app.route('/login')
def login():
    if 'user' in session:
        return redirect(url_for('dashboard'))
    return render_template('login.html')

@app.route('/consent')
@login_required
def consent():
    return render_template('consent.html')

@app.route('/dashboard')
@login_required
def dashboard():
    return render_template('dashboard.html')

@app.route('/counselling')
@login_required
def counselling():
    return render_template('counselling_request.html')

@app.route('/counselling-no-consent')
@login_required
def counselling_no_consent():
    return render_template('counselling_no_consent.html')

@app.route('/my-data')
@login_required
def my_data():
    return render_template('my_data.html')

@app.route('/admin')
@role_required('admin', 'counsellor')
def admin():
    return render_template('admin.html')

# ── Auth API ──────────────────────────────────────────────────────────────────

@app.route('/api/register', methods=['POST'])
def api_register():
    data          = request.get_json() or {}
    username      = data.get('username', '').strip()
    password      = data.get('password', '')
    full_name     = data.get('full_name', '').strip()
    student_number= data.get('student_number', '').strip()
    email         = data.get('email', '').strip().lower()

    if not username or not password:
        return jsonify({'error': 'Username and password are required'}), 400
    if len(password) < 8:
        return jsonify({'error': 'Password must be at least 8 characters'}), 400
    if not any(c.isdigit() for c in password):
        return jsonify({'error': 'Password must contain at least one number'}), 400
    if not full_name:
        return jsonify({'error': 'Full name is required'}), 400
    if not student_number:
        return jsonify({'error': 'Student number is required'}), 400
    if not email or '@' not in email:
        return jsonify({'error': 'A valid email address is required'}), 400
    if find_user(username):
        return jsonify({'error': 'Username already taken'}), 400

    pw_hash = generate_password_hash(password)
    db = get_db()
    try:
        cur = db.execute(
            '''INSERT INTO users (username, password, role, full_name, student_number, email)
               VALUES (?, ?, 'student', ?, ?, ?)''',
            (username, pw_hash, full_name, student_number, email)
        )
        db.commit()
        user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({'error': 'Username already taken'}), 400

    logger.info("New student registered: %s (%s)", username, student_number)
    session.permanent = True
    session['user'] = {
        'id': user_id, 'username': username, 'full_name': full_name,
        'role': 'student', 'consent_given': None
    }
    return jsonify({'username': username, 'role': 'student', 'next': '/consent'})

@app.route('/api/login', methods=['POST'])
def api_login():
    data     = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')

    if _is_locked(username):
        logger.warning("Account locked (too many attempts): %s", username)
        return jsonify({'error': 'Too many failed attempts. Please wait 5 minutes.'}), 429

    user = find_user(username)
    if not user or not check_password_hash(user.get('password', ''), password):
        _record_fail(username)
        logger.warning("Failed login attempt for: %s", username)
        return jsonify({'error': 'Invalid username or password'}), 401

    actual_username = user['username']   # always use DB username, not what was typed
    _clear_attempts(username)
    logger.info("User logged in: %s", actual_username)
    consent = user.get('consent_given')
    role    = user.get('role', 'student')
    session.permanent = True
    session['user'] = {
        'id': user['id'], 'username': actual_username,
        'full_name': user.get('full_name', ''),
        'role': role,
        'consent_given': consent
    }
    # Admin / counsellor skip the consent flow entirely
    if role in ('admin', 'counsellor'):
        next_page = '/admin'
    elif consent is None:
        next_page = '/consent'
    elif consent == 1:
        next_page = '/dashboard'
    else:
        next_page = '/counselling-no-consent'

    return jsonify({
        'username': actual_username, 'role': role,
        'consent_given': consent, 'next': next_page
    })

@app.route('/api/logout', methods=['POST'])
def api_logout():
    session.pop('user', None)
    return jsonify({'ok': True})

@app.route('/api/whoami')
def api_whoami():
    if 'user' in session:
        # Refresh consent from DB in case it changed in another tab
        uid = session['user'].get('id')
        if uid:
            row = get_db().execute(
                'SELECT consent_given, full_name FROM users WHERE id=?', (uid,)
            ).fetchone()
            if row:
                session['user'] = {
                    **session['user'],
                    'consent_given': row['consent_given'],
                    'full_name':     row['full_name'] or ''
                }
        return jsonify(session['user'])
    return jsonify({})

# ── Consent API ───────────────────────────────────────────────────────────────

@app.route('/api/consent', methods=['POST'])
@login_required
def api_consent():
    data   = request.get_json() or {}
    action = data.get('action')   # 'grant' or 'revoke'
    if action not in ('grant', 'revoke'):
        return jsonify({'error': 'action must be "grant" or "revoke"'}), 400

    given  = 1 if action == 'grant' else 0
    now    = datetime.now(timezone.utc).isoformat()
    db     = get_db()
    uid    = session['user']['id']

    db.execute(
        'UPDATE users SET consent_given=?, consent_date=? WHERE id=?',
        (given, now, uid)
    )
    db.execute(
        'INSERT INTO consent_logs (user_id, action, ip_address) VALUES (?,?,?)',
        (uid, 'granted' if given else 'revoked', request.remote_addr)
    )
    db.commit()

    # Refresh session with new consent state
    session['user'] = {**session['user'], 'consent_given': given}
    logger.info("Consent %s by user_id=%s", 'granted' if given else 'revoked', uid)

    next_page = '/dashboard' if given else '/counselling-no-consent'
    return jsonify({'consent_given': given, 'next': next_page})

@app.route('/api/consent', methods=['GET'])
@login_required
def api_consent_get():
    uid = session['user']['id']
    row = get_db().execute(
        'SELECT consent_given, consent_date FROM users WHERE id=?', (uid,)
    ).fetchone()
    return jsonify(dict(row) if row else {})

# ── Counselling API ───────────────────────────────────────────────────────────

@app.route('/api/counselling-request', methods=['POST'])
@login_required
def api_counselling_request():
    data    = request.get_json() or {}
    reason  = data.get('reason', '').strip()
    message = data.get('message', '').strip()
    urgency = data.get('urgency', 'normal')

    if not reason:
        return jsonify({'error': 'Please select a reason'}), 400
    if urgency not in ('low', 'normal', 'high', 'crisis'):
        urgency = 'normal'

    uid = session['user']['id']
    db  = get_db()
    db.execute(
        '''INSERT INTO counselling_requests (user_id, reason, message, urgency)
           VALUES (?, ?, ?, ?)''',
        (uid, reason, message, urgency)
    )
    db.commit()
    logger.info("Counselling request submitted by user_id=%s urgency=%s", uid, urgency)
    return jsonify({'ok': True, 'message': 'Your request has been received. A counsellor will contact you.'})

# ── POPIA Data Subject Rights ─────────────────────────────────────────────────

@app.route('/api/my-data', methods=['GET'])
@login_required
def api_my_data():
    uid = session['user']['id']
    db  = get_db()
    user = dict(db.execute(
        'SELECT id, username, full_name, student_number, email, role, consent_given, consent_date, created FROM users WHERE id=?',
        (uid,)
    ).fetchone())
    logs = [dict(r) for r in db.execute(
        'SELECT action, ip_address, logged_at FROM consent_logs WHERE user_id=? ORDER BY logged_at DESC',
        (uid,)
    ).fetchall()]
    requests = [dict(r) for r in db.execute(
        'SELECT reason, message, urgency, status, submitted_at FROM counselling_requests WHERE user_id=? ORDER BY submitted_at DESC',
        (uid,)
    ).fetchall()]
    return jsonify({'profile': user, 'consent_history': logs, 'counselling_requests': requests})

@app.route('/api/my-account', methods=['DELETE'])
@login_required
def api_delete_account():
    """POPIA s.24 right to erasure — anonymise and delete all personal data."""
    uid = session['user']['id']
    db  = get_db()
    anon = f'deleted_user_{uid}'
    db.execute(
        '''UPDATE users SET username=?, password='[deleted]', full_name='[deleted]',
           student_number='[deleted]', email='[deleted]', consent_given=NULL, consent_date=NULL
           WHERE id=?''',
        (anon, uid)
    )
    db.execute('DELETE FROM counselling_requests WHERE user_id=?', (uid,))
    db.execute('DELETE FROM consent_logs WHERE user_id=?', (uid,))
    db.commit()
    session.pop('user', None)
    logger.info("Account deleted (anonymised): user_id=%s", uid)
    return jsonify({'ok': True, 'message': 'Your account and personal data have been removed.'})

@app.route('/api/counselling-requests', methods=['GET'])
@role_required('admin', 'counsellor')
def api_counselling_requests():
    rows = get_db().execute('''
        SELECT cr.id, cr.reason, cr.message, cr.urgency, cr.status, cr.submitted_at,
               u.username, u.full_name, u.student_number, u.email,
               u.consent_given
        FROM counselling_requests cr
        JOIN users u ON u.id = cr.user_id
        ORDER BY cr.submitted_at DESC
    ''').fetchall()
    return jsonify([dict(r) for r in rows])

@app.route('/api/counselling-requests/<int:req_id>/status', methods=['PATCH'])
@role_required('admin', 'counsellor')
def api_update_request_status(req_id):
    data   = request.get_json() or {}
    status = data.get('status', '').strip()
    if status not in ('pending', 'in_progress', 'resolved', 'referred'):
        return jsonify({'error': 'Invalid status'}), 400
    db = get_db()
    db.execute('UPDATE counselling_requests SET status=? WHERE id=?', (status, req_id))
    db.commit()
    logger.info("Request #%s status updated to '%s' by admin %s", req_id, status, session['user']['username'])
    return jsonify({'ok': True, 'id': req_id, 'status': status})

# ── Wellness Tracking API ─────────────────────────────────────────────────────

@app.route('/api/mood', methods=['POST'])
@login_required
def api_mood_post():
    uid  = session['user']['id']
    data = request.get_json() or {}
    score = data.get('score')
    note  = data.get('note', '').strip()
    if not isinstance(score, int) or not (1 <= score <= 10):
        return jsonify({'error': 'Score must be an integer 1-10'}), 400
    db = get_db()
    db.execute(
        'INSERT INTO mood_entries (user_id, score, note) VALUES (?,?,?)',
        (uid, score, note)
    )
    db.commit()
    logger.info("Mood entry by user_id=%s score=%s", uid, score)
    return jsonify({'ok': True, 'score': score})

@app.route('/api/mood', methods=['GET'])
@login_required
def api_mood_get():
    uid  = session['user']['id']
    rows = get_db().execute(
        'SELECT score, note, logged_at FROM mood_entries WHERE user_id=? ORDER BY logged_at DESC LIMIT 30',
        (uid,)
    ).fetchall()
    return jsonify([dict(r) for r in rows])

SURVEY_QUESTIONS = {
    'stress': [
        'I feel overwhelmed by my workload',
        'I struggle to relax even when I have free time',
        'I experience physical symptoms of stress (headaches, tension)',
        'I feel in control of my responsibilities',
        'I have enough time for self-care',
    ],
    'anxiety': [
        'I feel nervous or on edge without a clear reason',
        'I avoid situations that make me anxious',
        'Anxious thoughts interfere with my concentration',
        'I experience racing heartbeat or shortness of breath',
        'I worry excessively about future events',
    ],
    'sleep': [
        'I fall asleep within 30 minutes of going to bed',
        'I wake up during the night and struggle to fall back asleep',
        'I feel rested after sleeping',
        'I use screens for more than 1 hour before bed',
        'I sleep less than 6 hours on most nights',
    ],
    'academic': [
        'I feel confident about meeting academic deadlines',
        'I experience significant exam or assignment anxiety',
        'I feel my academic performance has suffered recently',
        'I ask for help when I struggle academically',
        'I feel pressure from family or peers about my grades',
    ],
}

@app.route('/api/survey/questions/<survey_type>', methods=['GET'])
@login_required
def api_survey_questions(survey_type):
    if survey_type not in SURVEY_QUESTIONS:
        return jsonify({'error': 'Unknown survey type'}), 404
    return jsonify({'survey_type': survey_type, 'questions': SURVEY_QUESTIONS[survey_type]})

@app.route('/api/survey', methods=['POST'])
@login_required
def api_survey_post():
    import json as _json
    uid  = session['user']['id']
    data = request.get_json() or {}
    survey_type = data.get('survey_type', '')
    answers     = data.get('answers', [])
    if survey_type not in SURVEY_QUESTIONS:
        return jsonify({'error': 'Unknown survey type'}), 400
    if not isinstance(answers, list) or len(answers) != len(SURVEY_QUESTIONS[survey_type]):
        return jsonify({'error': 'Answer count mismatch'}), 400
    for a in answers:
        if not isinstance(a, int) or not (1 <= a <= 5):
            return jsonify({'error': 'Each answer must be 1-5'}), 400
    score = sum(answers)
    db = get_db()
    db.execute(
        'INSERT INTO survey_responses (user_id, survey_type, answers, score) VALUES (?,?,?,?)',
        (uid, survey_type, _json.dumps(answers), score)
    )
    db.commit()
    logger.info("Survey '%s' submitted by user_id=%s score=%s", survey_type, uid, score)
    return jsonify({'ok': True, 'survey_type': survey_type, 'score': score})

@app.route('/api/survey/history', methods=['GET'])
@login_required
def api_survey_history():
    uid  = session['user']['id']
    rows = get_db().execute(
        'SELECT survey_type, score, submitted_at FROM survey_responses WHERE user_id=? ORDER BY submitted_at DESC LIMIT 40',
        (uid,)
    ).fetchall()
    return jsonify([dict(r) for r in rows])

# ── Appointment API ───────────────────────────────────────────────────────────

@app.route('/api/counsellors', methods=['GET'])
@login_required
def api_counsellors():
    rows = get_db().execute('''
        SELECT u.id, u.full_name, u.email,
               cp.bio, cp.specialisation, cp.session_types, cp.available
        FROM counsellor_profiles cp
        JOIN users u ON u.id = cp.user_id
        WHERE cp.available = 1
        ORDER BY u.full_name
    ''').fetchall()
    return jsonify([dict(r) for r in rows])

@app.route('/api/slots', methods=['GET'])
@login_required
def api_slots():
    counsellor_id = request.args.get('counsellor_id', type=int)
    session_type  = request.args.get('session_type', '')
    query = '''
        SELECT s.id, s.counsellor_id, s.slot_start, s.slot_end, s.session_type,
               u.full_name AS counsellor_name
        FROM appointment_slots s
        JOIN users u ON u.id = s.counsellor_id
        WHERE s.booked = 0 AND s.slot_start >= datetime('now')
    '''
    params = []
    if counsellor_id:
        query += ' AND s.counsellor_id = ?'
        params.append(counsellor_id)
    if session_type in ('online', 'in_person'):
        query += ' AND s.session_type = ?'
        params.append(session_type)
    query += ' ORDER BY s.slot_start LIMIT 60'
    rows = get_db().execute(query, params).fetchall()
    return jsonify([dict(r) for r in rows])

@app.route('/api/appointments', methods=['POST'])
@login_required
def api_book_appointment():
    uid  = session['user']['id']
    data = request.get_json() or {}
    slot_id      = data.get('slot_id')
    is_emergency = int(bool(data.get('is_emergency', False)))

    if not slot_id:
        return jsonify({'error': 'slot_id is required'}), 400

    db   = get_db()
    slot = db.execute(
        'SELECT * FROM appointment_slots WHERE id=?', (slot_id,)
    ).fetchone()
    if not slot:
        return jsonify({'error': 'Slot not found'}), 404
    if slot['booked']:
        return jsonify({'error': 'This slot has already been booked. Please choose another.'}), 409

    # Prevent double-booking the same student in overlapping slots
    clash = db.execute('''
        SELECT a.id FROM appointments a
        JOIN appointment_slots s ON s.id = a.slot_id
        WHERE a.student_id = ?
          AND a.status NOT IN ('cancelled')
          AND s.slot_start < ? AND s.slot_end > ?
    ''', (uid, slot['slot_end'], slot['slot_start'])).fetchone()
    if clash:
        return jsonify({'error': 'You already have an appointment at that time.'}), 409

    db.execute('UPDATE appointment_slots SET booked=1 WHERE id=?', (slot_id,))
    cur = db.execute(
        '''INSERT INTO appointments
           (student_id, slot_id, counsellor_id, session_type, is_emergency, status)
           VALUES (?,?,?,?,?,'confirmed')''',
        (uid, slot_id, slot['counsellor_id'], slot['session_type'], is_emergency)
    )
    db.commit()
    appt_id = cur.lastrowid
    logger.info("Appointment #%s booked by student_id=%s slot_id=%s emergency=%s",
                appt_id, uid, slot_id, is_emergency)
    return jsonify({'ok': True, 'appointment_id': appt_id,
                    'message': 'Appointment confirmed! The counsellor will contact you with joining details.'})

@app.route('/api/my-appointments', methods=['GET'])
@login_required
def api_my_appointments():
    uid  = session['user']['id']
    rows = get_db().execute('''
        SELECT a.id, a.status, a.session_type, a.is_emergency, a.notes, a.booked_at,
               s.slot_start, s.slot_end,
               u.full_name AS counsellor_name, u.email AS counsellor_email
        FROM appointments a
        JOIN appointment_slots s ON s.id = a.slot_id
        JOIN users u ON u.id = a.counsellor_id
        WHERE a.student_id = ?
        ORDER BY s.slot_start DESC
    ''', (uid,)).fetchall()
    return jsonify([dict(r) for r in rows])

@app.route('/api/appointments/<int:appt_id>/cancel', methods=['DELETE'])
@login_required
def api_cancel_appointment(appt_id):
    uid = session['user']['id']
    db  = get_db()
    appt = db.execute(
        'SELECT * FROM appointments WHERE id=? AND student_id=?', (appt_id, uid)
    ).fetchone()
    if not appt:
        return jsonify({'error': 'Appointment not found'}), 404
    if appt['status'] == 'cancelled':
        return jsonify({'error': 'Already cancelled'}), 400
    db.execute("UPDATE appointments SET status='cancelled' WHERE id=?", (appt_id,))
    db.execute("UPDATE appointment_slots SET booked=0 WHERE id=?", (appt['slot_id'],))
    db.commit()
    logger.info("Appointment #%s cancelled by student_id=%s", appt_id, uid)
    return jsonify({'ok': True, 'message': 'Appointment cancelled. The slot is now available again.'})

@app.route('/api/admin/appointments', methods=['GET'])
@role_required('admin', 'counsellor')
def api_admin_appointments():
    rows = get_db().execute('''
        SELECT a.id, a.status, a.session_type, a.is_emergency, a.notes, a.booked_at,
               s.slot_start, s.slot_end,
               st.full_name AS student_name, st.student_number, st.email AS student_email,
               cu.full_name AS counsellor_name
        FROM appointments a
        JOIN appointment_slots s  ON s.id = a.slot_id
        JOIN users st             ON st.id = a.student_id
        JOIN users cu             ON cu.id = a.counsellor_id
        ORDER BY s.slot_start DESC
    ''').fetchall()
    return jsonify([dict(r) for r in rows])

@app.route('/api/admin/appointments/<int:appt_id>/status', methods=['PATCH'])
@role_required('admin', 'counsellor')
def api_admin_appt_status(appt_id):
    data   = request.get_json() or {}
    status = data.get('status', '').strip()
    notes  = data.get('notes', '').strip()
    if status not in ('confirmed', 'completed', 'cancelled', 'rescheduled', 'no_show'):
        return jsonify({'error': 'Invalid status'}), 400
    db = get_db()
    appt = db.execute('SELECT slot_id FROM appointments WHERE id=?', (appt_id,)).fetchone()
    if not appt:
        return jsonify({'error': 'Not found'}), 404
    db.execute(
        'UPDATE appointments SET status=?, notes=? WHERE id=?',
        (status, notes, appt_id)
    )
    if status == 'cancelled':
        db.execute('UPDATE appointment_slots SET booked=0 WHERE id=?', (appt['slot_id'],))
    db.commit()
    logger.info("Appointment #%s status→'%s' by %s", appt_id, status, session['user']['username'])
    return jsonify({'ok': True, 'id': appt_id, 'status': status})

@app.route('/api/admin/slots', methods=['POST'])
@role_required('admin', 'counsellor')
def api_admin_add_slot():
    """Admin / counsellor adds an availability slot."""
    data          = request.get_json() or {}
    counsellor_id = data.get('counsellor_id') or session['user']['id']
    slot_start    = data.get('slot_start', '').strip()
    slot_end      = data.get('slot_end', '').strip()
    session_type  = data.get('session_type', 'online')
    if not slot_start or not slot_end:
        return jsonify({'error': 'slot_start and slot_end required'}), 400
    if session_type not in ('online', 'in_person'):
        session_type = 'online'
    # Reject past slots
    try:
        start_dt = datetime.strptime(slot_start, '%Y-%m-%d %H:%M:%S')
        end_dt   = datetime.strptime(slot_end,   '%Y-%m-%d %H:%M:%S')
    except ValueError:
        return jsonify({'error': 'Invalid datetime format. Use YYYY-MM-DD HH:MM:SS'}), 400
    if start_dt <= datetime.now():
        return jsonify({'error': 'Slot start time must be in the future'}), 400
    if end_dt <= start_dt:
        return jsonify({'error': 'End time must be after start time'}), 400
    db = get_db()
    # Check for overlap on same counsellor
    clash = db.execute('''
        SELECT id FROM appointment_slots
        WHERE counsellor_id=? AND slot_start < ? AND slot_end > ?
    ''', (counsellor_id, slot_end, slot_start)).fetchone()
    if clash:
        return jsonify({'error': 'Slot overlaps with an existing slot'}), 409
    db.execute(
        'INSERT INTO appointment_slots (counsellor_id, slot_start, slot_end, session_type) VALUES (?,?,?,?)',
        (counsellor_id, slot_start, slot_end, session_type)
    )
    db.commit()
    return jsonify({'ok': True, 'message': 'Slot added'})

# ── Wellness page routes ──────────────────────────────────────────────────────

@app.route('/wellness')
@login_required
def wellness():
    return render_template('wellness.html')

@app.route('/appointments')
@login_required
def appointments():
    return render_template('appointments.html')

@app.route('/admin/appointments')
@role_required('admin', 'counsellor')
def admin_appointments():
    return render_template('admin_appointments.html')

# ── Error handlers ────────────────────────────────────────────────────────────

@app.errorhandler(404)
def not_found(e):
    return render_template('404.html'), 404

@app.errorhandler(500)
def server_error(e):
    logger.error("Internal server error: %s", e)
    return render_template('500.html'), 500

if __name__ == '__main__':
    app.run(debug=True)
