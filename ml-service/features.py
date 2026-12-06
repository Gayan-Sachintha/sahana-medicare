"""Feature list shared by training and prediction. Keep it in the same order as the backend sends them."""

FEATURES = [
    "patients_ahead",      # people in front of the patient when they joined the queue
    "doctors_on_duty",     # OPD doctors / counters working
    "hour",                # hour of arrival (0-23, Sri Lanka time)
    "weekday",             # 0 = Sunday ... 6 = Saturday
    "avg_consult_mins",    # average minutes per patient in the last few consultations
    "priority",            # 0 normal, 1 elderly/pregnant, 2 emergency
    "is_holiday",          # 1 on Poya / public holidays
    "arrivals_last_hour",  # how busy the clinic is right now
]
TARGET = "wait_mins"       # minutes from arrival until the consultation started
