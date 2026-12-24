import { CONFIG } from '../config';
import { authFetch, withAuthHeaders } from './auth';

async function saveTrainingData() {
    var training = JSON.parse(localStorage.getItem('my-training-room') || '[]');

    // If logged in profile, save training list to database.
    var profile_user_id = localStorage.getItem('wordmage-profile-user_id');
    if (profile_user_id) {
        try {
            var options = {
                method: 'post',
                headers: withAuthHeaders({ 'Content-type': 'application/json' }),
                body: JSON.stringify({ user_id: profile_user_id, training })
            };
            var response = authFetch(`${CONFIG.domain}/savetraining`, options);
        } catch (e) {
            console.log('Problem saving training data', e);
        }
    }
}

const DataSource = { saveTrainingData };

export default DataSource;
