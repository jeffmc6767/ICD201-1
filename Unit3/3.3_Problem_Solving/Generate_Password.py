import random 
import string

characters = random.randint(8, 15)

def RandomLetter():
        return random.choice(string.ascii_letters)

def RandomNumber():
        return str(random.randint(0, 9))

password = ""

for x in range(characters):
    type = random.randint(1,2)
    if type == 1:
        password += RandomLetter()
    elif type == 2:
        password += RandomNumber()

print(password)
