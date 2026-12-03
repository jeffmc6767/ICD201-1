import random
#1
# grade = []

# for x in range(5):
#     mark = int(input("Please enter you grade"))
#     grade.append(mark)

# print(max(grade))

#2
# numbers = []

# for x in range(15):
#     number = random.randint(1,1000)
#     numbers.append(number)

# print(sum(numbers))
# print(numbers)

#3

# fifty = []

# for x in range(50):
#     age = random.randint(1,100)
#     fifty.append(age)

# max = max(fifty)
# minimum = min(fifty)

# print(max-minimum)
# print(fifty)

#4: 

def speacial():
    weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
    sandwiches = [
        "Italian B.M.T.",
        "Tuna",
        "Turkey Breast",
        "Subway Club",
        "Chicken & Bacon Ranch Melt"
    ]
    
    day = input("Enter a day of the week: ").strip().capitalize()
    
    if day in ["Saturday", "Sunday"]:
        print("No discound")
    elif day in weekdays:
        index = weekdays.index(day)
        print(f"On {day}, the discounted sandwich is the **{sandwiches[index]}**!")
    else:
        print("Please enter again")

speacial()
